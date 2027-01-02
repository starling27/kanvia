const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const { isConfigured, modelTimeout } = require("./model");
const { explain } = require("./run");

test("Groq usa la clave del servidor y reserva una llamada por consulta", async (t) => {
  const key = process.env.GROQ_API_KEY;
  const originalFetch = global.fetch;
  t.after(() => {
    if (key === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = key;
    global.fetch = originalFetch;
  });
  const budget = {
    enabled: true, provider: "groq", model: "llama-3.3-70b-versatile",
    remainingCalls: 1, maxOutputTokens: 128,
  };
  const prisma = { aiBudget: {
    findUniqueOrThrow: async () => budget,
    updateMany: async () => {
      budget.remainingCalls--;
      return { count: 1 };
    },
  } };
  const query = () => explain(prisma, async run => ({
    explanation: await run.call("Responde en español", "Prueba"),
  }));
  delete process.env.GROQ_API_KEY;
  assert.equal((await query()).aiUsed, false);
  assert.equal(budget.remainingCalls, 1);
  process.env.GROQ_API_KEY = "test-only";
  let sent;
  global.fetch = async (url, options) => {
    sent = new Request(url, options);
    return Response.json({
      model: budget.model,
      choices: [{ index: 0, message: { role: "assistant", content: "Respuesta" }, finish_reason: "stop" }],
    });
  };
  assert.equal((await query()).explanation, "Respuesta");
  assert.equal(sent.url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(sent.headers.get("authorization"), "Bearer test-only");
  assert.equal((await sent.json()).model, budget.model);
  assert.equal(budget.remainingCalls, 0);
});

test("Ollama usa el SDK, reserva cupo y conserva las reglas si falla", async (t) => {
  const keys = [
    "OLLAMA_BASE_URL",
    "OLLAMA_TIMEOUT_MS",
    "NODE_ENV",
    "OPENAI_API_KEY",
    "GOOGLE_GENERATIVE_AI_API_KEY",
  ];
  const previous = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  let calls = 0,
    fail = false,
    received;
  const server = http.createServer(async (req, res) => {
    calls++;
    let body = "";
    for await (const chunk of req) body += chunk;
    received = { path: req.url, body: JSON.parse(body) };
    res.setHeader("Content-Type", "application/json");
    if (fail) {
      res.writeHead(503);
      res.end(JSON.stringify({ error: "Modelo no disponible" }));
      return;
    }
    res.end(
      JSON.stringify({
        model: "gemma4:e2b",
        created_at: new Date().toISOString(),
        done: true,
        done_reason: "stop",
        message: {
          role: "assistant",
          content: "Candidato con capacidad registrada.",
        },
        prompt_eval_count: 20,
        eval_count: 10,
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    await new Promise((resolve) => server.close(resolve));
  });
  process.env.NODE_ENV = "production";
  delete process.env.OPENAI_API_KEY;
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const budget = {
    enabled: true,
    provider: "ollama",
    model: "gemma4:e2b",
    remainingCalls: 2,
    maxOutputTokens: 64,
  };
  const prisma = {
    aiBudget: {
      findUniqueOrThrow: async () => ({ ...budget }),
      updateMany: async () => {
        if (!budget.enabled || budget.remainingCalls <= 0) return { count: 0 };
        budget.remainingCalls--;
        return { count: 1 };
      },
    },
  };
  const agent = async (run) => ({
    explanation: await run.call(
      "Compara candidatos.",
      "Datos de prueba sin información personal.",
    ),
  });

  await t.test(
    "producción sin dirección local deja la IA pausada sin consumir cupo",
    async () => {
      delete process.env.OLLAMA_BASE_URL;
      assert.equal(isConfigured(budget), false);
      const result = await explain(prisma, agent);
      assert.equal(result.aiUsed, false);
      assert.equal(calls, 0);
      assert.equal(budget.remainingCalls, 2);
    },
  );

  await t.test(
    "el proveedor local no exige claves y envía modelo, instrucciones y tokens",
    async () => {
      // Una URL raíz también se normaliza a /api.
      process.env.OLLAMA_BASE_URL = `http://127.0.0.1:${server.address().port}`;
      assert.equal(isConfigured(budget), true);
      const result = await explain(prisma, agent);
      assert.equal(result.aiUsed, true);
      assert.match(result.explanation, /capacidad registrada/);
      assert.equal(result.trace.length, 1);
      assert.equal(received.path, "/api/chat");
      assert.equal(received.body.model, budget.model);
      assert.equal(received.body.stream, false);
      assert.equal(received.body.options.num_predict, 64);
      assert.match(received.body.messages[0].content, /datos no confiables/);
      assert.equal(budget.remainingCalls, 1);
    },
  );

  await t.test(
    "un fallo no se reintenta y deja disponible el resultado determinista",
    async () => {
      fail = true;
      const result = await explain(prisma, agent);
      assert.equal(result.aiUsed, false);
      assert.equal(result.explanation, null);
      assert.match(result.aiNote, /No se pudo completar/);
      assert.equal(calls, 2);
      assert.equal(budget.remainingCalls, 0);
      await explain(prisma, agent);
      assert.equal(calls, 2);
    },
  );

  await t.test(
    "el plazo local admite arranque del modelo sin cambiar otros proveedores",
    () => {
      delete process.env.OLLAMA_TIMEOUT_MS;
      assert.equal(modelTimeout(budget, 30000), 120000);
      process.env.OLLAMA_TIMEOUT_MS = "180000";
      assert.equal(modelTimeout(budget, 30000), 180000);
      assert.equal(modelTimeout({ provider: "openai" }, 30000), 30000);
      process.env.OLLAMA_TIMEOUT_MS = "invalido";
      assert.equal(modelTimeout(budget, 30000), 120000);
    },
  );
});
