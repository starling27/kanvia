require('fs').mkdirSync('work', {recursive:true});
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const argon2 = require("argon2");
const { randomUUID } = require("crypto");
require("dotenv").config();
require("../backend/test-safety").assertLocalTestSource();
const { execFileSync } = require("child_process");
const schema = "e2e_" + randomUUID().replaceAll("-", "");
const baseUrl = process.env.DATABASE_URL;
const testUrl = new URL(baseUrl);
testUrl.searchParams.set("schema", schema);
process.env.DATABASE_URL = testUrl.toString();
execFileSync(
  process.execPath,
  [require.resolve("prisma/build/index.js"), "migrate", "deploy"],
  { env: process.env, stdio: "pipe" },
);
const { app, prisma } = require("../backend/server");
async function main() {
  const suffix = randomUUID(),
    username = "jefferson";
  const user = await prisma.user.update({
    where: { id: "initial-admin" },
    data: {
      active: true,
      mustChangePassword: false,
      passwordHash: await argon2.hash("prueba-larga-segura"),
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  process.env.APP_ORIGIN = origin;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(origin);
    await page.getByLabel("Usuario", { exact: true }).fill(username);
    await page
      .getByLabel("Contraseña", { exact: true })
      .fill("prueba-larga-segura");
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/api/snapshot") && r.status() === 200,
      ),
      page.getByRole("button", { name: "Ingresar", exact: true }).click(),
    ]);
    const legacy = require("../dist/model-server.cjs").initialData();
    const imported = await page.evaluate(async (data) => {
      const r = await fetch("/api/admin/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return { status: r.status, data: await r.json() };
    }, legacy);
    assert.equal(imported.status, 201, JSON.stringify(imported.data));
    assert.equal(imported.data.cards, 14);
    const duplicate = await page.evaluate(
      async (data) =>
        (
          await fetch("/api/admin/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          })
        ).status,
      legacy,
    );
    assert.equal(duplicate, 409);
    await page.reload();
    await page.getByRole("button", { name: "Tablero", exact: true }).click();
    await page
      .getByLabel("Nombre del tablero", { exact: true })
      .fill("Piloto " + suffix);
    await page
      .getByRole("button", { name: "Crear tablero", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Piloto " + suffix, exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Tarjeta", exact: true }).click();
    await page
      .getByLabel("Nombre de la tarjeta", { exact: true })
      .fill("Integración verificada");
    await page.getByLabel("JIRA", { exact: true }).fill("KAN-123");
    await page.mouse.click(1, 1);
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("dialog").count(), 1);
    assert.equal(await page.getByLabel("JIRA", { exact: true }).inputValue(), "KAN-123");
    await page.getByLabel("Complejidad (horas)", { exact: true }).fill("100");
    await page
      .getByRole("button", { name: "Crear tarjeta", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Integración verificada", exact: true })
      .waitFor();
    await page
      .getByRole("heading", { name: "Integración verificada", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Recomendar responsable", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Explicar con IA", exact: true })
      .click();
    await page.getByText("Asistencia IA pausada.", { exact: false }).waitFor();
    await page.getByRole("button",{name:"Editar tarjeta",exact:true}).click();
    await page.getByLabel("Nombre de la tarjeta",{exact:true}).waitFor();
    assert.equal(await page.getByLabel("JIRA",{exact:true}).inputValue(),"KAN-123");
    await page.getByLabel("Descripción",{exact:true}).fill("Edición desde el detalle verificada");
    await page.getByRole("button",{name:"Guardar cambios",exact:true}).click();
    await page.getByRole("heading",{name:"Integración verificada",exact:true}).click();
    await page
      .getByRole("button", { name: "Cerrar", exact: true })
      .last()
      .click();
    await page.screenshot({ path: "work/online-board.png" });
    await page
      .getByRole("button", { name: "Administración", exact: true })
      .click();
    await page.getByRole("heading", { name: "Cuentas", exact: true }).waitFor();
    await page.getByRole("button",{name:"Automatización",exact:true}).click();
    assert.equal(await page.getByRole("heading",{name:"Cuentas",exact:true}).isVisible(),false);
    await page.getByRole("heading",{name:"Token de Automatización",exact:true}).waitFor();
    await page.getByRole("button",{name:"Importación",exact:true}).click();
    await page.getByRole("heading",{name:"Importación inicial",exact:true}).waitFor();
    await page.getByRole("button",{name:"Asistencia IA",exact:true}).click();
    await page.getByRole("heading",{name:"Asistencia agéntica",exact:true}).waitFor();
    await page.locator('select[name="provider"]').selectOption("ollama");
    await page.getByLabel("Modelo", { exact: true }).fill("gemma4:e2b");
    const [savedOllama] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/admin/ai") && r.request().method() === "PUT"),
      page.getByRole("button", { name: "Guardar configuración", exact: true }).click(),
    ]);
    assert.equal(savedOllama.status(), 200);
    const savedBudget = await prisma.aiBudget.findUniqueOrThrow({ where: { id: "main" } });
    assert.equal(savedBudget.provider, "ollama");
    assert.equal(savedBudget.model, "gemma4:e2b");
    await page.getByRole("button",{name:"Cuentas",exact:true}).click();
    await page
      .getByRole("button", { name: "Cerrar", exact: true })
      .last()
      .click();
    await prisma.person.createMany({data:Array.from({length:25},(_,i)=>({name:"Responsable tabla "+String(i).padStart(2,"0"),weeklyHours:40}))});
    await page.reload();
    await page.getByRole("heading",{name:"Integración verificada",exact:true}).waitFor();
    await page.getByRole("button",{name:"Responsables",exact:true}).click();
    await page.getByLabel("Buscar responsables",{exact:true}).fill("Responsable tabla");
    const table=page.getByRole("table",{name:"Responsables",exact:true});
    assert.equal(await table.locator("tbody tr").count(),10);
    await page.getByRole("button",{name:"Siguiente",exact:true}).click();
    await table.getByRole("button",{name:"Responsable tabla 10",exact:true}).waitFor();
    await page.getByLabel("Filas por página",{exact:true}).selectOption("25");
    assert.equal(await table.locator("tbody tr").count(),25);
    await page.getByRole("button",{name:"Editar Responsable tabla 01",exact:true}).click();
    await page.getByLabel("Capacidad semanal (horas)",{exact:true}).fill("30");
    await page.getByRole("button",{name:"Guardar",exact:true}).click();
    await page.getByRole("table",{name:"Responsables",exact:true}).waitFor();
    assert.equal(await page.getByLabel("Buscar responsables",{exact:true}).inputValue(),"Responsable tabla");
    assert.equal(await table.locator("tbody tr").count(),25);
    await page.screenshot({path:"work/responsables-table.png"});
    const padding=await page.getByRole("dialog").locator(".dialog-body").evaluate(el=>parseFloat(getComputedStyle(el).paddingLeft));
    assert.ok(padding>=28);
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.getByRole("dialog").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.screenshot({path:"work/responsables-mobile.png"});
    await page.setViewportSize({width:1440,height:1000});
    await page.getByRole("button",{name:"Cerrar",exact:true}).last().click();
    await page.getByRole("button", { name: "Clientes", exact: true }).click();
    const clientDialog = page.getByRole("dialog");
    for (const [oldName, newName] of [["Seguros Sol", "Pagos vida"], ["Banco Norte", "Indemnizaciones"]]) {
      await clientDialog.getByRole("button", { name: "Crear cliente", exact: true }).click();
      await clientDialog.getByLabel("Nombre", { exact: true }).fill(oldName);
      const [createdClient] = await Promise.all([
        page.waitForResponse((r) => r.url().endsWith("/api/clients") && r.request().method() === "POST"),
        clientDialog.getByRole("button", { name: "Guardar", exact: true }).click(),
      ]);
      assert.equal(createdClient.status(), 201);
      const client = await createdClient.json();
      await clientDialog.getByRole("table", { name: "Clientes", exact: true }).waitFor();
      const linkedCard = await prisma.card.findFirstOrThrow({ where: { name: "Integración verificada" } });
      await prisma.cardClient.create({ data: { cardId: linkedCard.id, clientId: client.id } });
      await clientDialog.getByRole("button", { name: "Editar " + oldName, exact: true }).click();
      await clientDialog.getByLabel("Nombre", { exact: true }).fill(newName);
      const [renamedClient] = await Promise.all([
        page.waitForResponse((r) => r.url().endsWith("/api/admin/clients/" + client.id) && r.request().method() === "PUT"),
        clientDialog.getByRole("button", { name: "Guardar", exact: true }).click(),
      ]);
      assert.equal(renamedClient.status(), 200);
      await clientDialog.getByRole("table", { name: "Clientes", exact: true }).waitFor();
      assert.equal((await prisma.client.findUniqueOrThrow({ where: { id: client.id } })).name, newName);
      assert.ok(await prisma.cardClient.findUnique({ where: { cardId_clientId: { cardId: linkedCard.id, clientId: client.id } } }));
    }
    await clientDialog.getByRole("button", { name: "Crear cliente", exact: true }).click();
    await clientDialog.getByLabel("Nombre", { exact: true }).fill("Cliente de prueba de error");
    await page.route("**/api/clients", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "No se pudo guardar el cliente. Intenta de nuevo." }) }));
    await clientDialog.getByRole("button", { name: "Guardar", exact: true }).click();
    await clientDialog.getByRole("alert").filter({ hasText: "No se pudo guardar el cliente" }).waitFor();
    assert.equal(await clientDialog.getByLabel("Nombre", { exact: true }).inputValue(), "Cliente de prueba de error");
    await page.unroute("**/api/clients");
    await page.route("**/api/snapshot", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Lista no disponible" }) }));
    const [savedBeforeRefreshFailure] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/clients") && r.request().method() === "POST"),
      clientDialog.getByRole("button", { name: "Guardar", exact: true }).click(),
    ]);
    assert.equal(savedBeforeRefreshFailure.status(), 201);
    await clientDialog.getByRole("alert").filter({ hasText: "Los cambios se guardaron" }).waitFor();
    assert.equal(await clientDialog.getByLabel("Nombre", { exact: true }).count(), 0);
    assert.equal(await prisma.client.count({ where: { name: "Cliente de prueba de error" } }), 1);
    await page.unroute("**/api/snapshot");
    await clientDialog.getByRole("button", { name: "Cerrar", exact: true }).click();
    const snapshots = await page.evaluate(() =>
      fetch("/api/snapshot").then((r) => r.json()),
    );
    const b = snapshots.boards.find((b) => b.name === "Piloto " + suffix),
      card = b.allCards[0];
    assert.equal(card.jira, "KAN-123");
    assert.ok(await page.locator(".cardjira").filter({ hasText: "KAN-123" }).count());
    const call = (path, method, body) =>
      page.evaluate(
        async ({ path, method, body }) => {
          const r = await fetch("/api" + path, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          return {
            status: r.status,
            body: r.status === 204 ? null : await r.json(),
          };
        },
        { path, method, body },
      );
    const person = (
      await call("/people", "POST", { name: "Persona " + suffix, color: 0 })
    ).body;
    await prisma.person.update({
      where: { id: person.id },
      data: { weeklyHours: 40 },
    });
    await prisma.aiBudget.update({
      where: { id: "main" },
      data: {
        enabled: true,
        provider: "openai",
        model: "gpt-4.1-mini",
        remainingCalls: 1,
      },
    });
    const originalFetch = global.fetch;
    const originalKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "test-only";
    let modelCalls = 0;
    global.fetch = async (url, options) => {
      if (!String(url).startsWith("https://api.openai.com/"))
        return originalFetch(url, options);
      modelCalls++;
      const message = {
        role: "assistant",
        content: "Candidato recomendado por capacidad semanal registrada. El administrador confirma.",
      };
      return new Response(
        JSON.stringify({
          id: "mock",
          object: "chat.completion",
          created: 1,
          model: "gpt-4.1-mini",
          choices: [
            {
              index: 0,
              message,
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 20, completion_tokens: 20, total_tokens: 40 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };
    try {
      const ai = await call("/cards/" + card.id + "/recommend", "POST", {
        explain: true,
      });
      assert.equal(ai.status, 200, JSON.stringify(ai.body));
      assert.equal(ai.body.aiUsed, true);
      assert.equal(modelCalls, 1);
      assert.equal(
        (await prisma.aiBudget.findUnique({ where: { id: "main" } }))
          .remainingCalls,
        0,
      );
    } finally {
      global.fetch = originalFetch;
      if (originalKey) process.env.OPENAI_API_KEY = originalKey;
      else delete process.env.OPENAI_API_KEY;
    }
    const tokenResult = await call("/admin/service-token", "POST", {});
    assert.equal(tokenResult.status, 201);
    const serviceCheck = await page.evaluate(async (token) => {
      const headers = { Authorization: "Bearer " + token };
      return {
        read: (await fetch("/api/snapshot", { headers })).status,
        people: (
          await fetch("/api/people", {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: "{}",
          })
        ).status,
        users: (await fetch("/api/admin/users", { headers })).status,
      };
    }, tokenResult.body.token);
    assert.deepEqual(serviceCheck, { read: 200, people: 403, users: 403 });
    await call("/admin/service-token", "DELETE");
    const revoked = await page.evaluate(
      async (token) =>
        (
          await fetch("/api/snapshot", {
            headers: { Authorization: "Bearer " + token },
          })
        ).status,
      tokenResult.body.token,
    );
    assert.equal(revoked, 401);
    const doc = await prisma.user.create({
      data: {
        username: "doc-" + suffix,
        name: "Documentación",
        role: "DOCUMENTATION",
        personId: person.id,
        passwordHash: await argon2.hash("prueba-larga-segura"),
      },
    });
    const updated = await call("/boards/" + b.id + "/cards/" + card.id, "PUT", {
      version: card.version,
      name: card.name,
      description: "Descripción original",
      totalHours: 100,
      columnId: card.columnId,
      laneId: card.laneId,
      assignments: [{ personId: person.id, hours: 100, dueDate: "2027-01-30" }],
      clientIds: [],
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    const archived=await call("/cards/"+card.id+"/archive","POST",{version:updated.body.version,archived:true});
    assert.equal(archived.status,200,JSON.stringify(archived.body));
    const restored=await call("/cards/"+card.id+"/archive","POST",{version:archived.body.version,archived:false});
    assert.equal(restored.status,200,JSON.stringify(restored.body));
    updated.body=restored.body;
    const historyResponse=await page.evaluate(async id=>fetch("/api/cards/"+id+"/history").then(r=>r.json()),card.id);
    assert.ok(historyResponse.some(e=>e.type==="ARCHIVED"));assert.ok(historyResponse.some(e=>e.type==="RESTORED"));
    await page
      .getByRole("button", { name: "Cerrar sesión", exact: true })
      .click();
    await page.getByLabel("Usuario", { exact: true }).fill(doc.username);
    await page
      .getByLabel("Contraseña", { exact: true })
      .fill("prueba-larga-segura");
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/api/snapshot") && r.status() === 200,
      ),
      page.getByRole("button", { name: "Ingresar", exact: true }).click(),
    ]);
    await page.getByLabel("Tablero", { exact: true }).selectOption(b.id);
    await page
      .getByRole("heading", { name: "Integración verificada", exact: true })
      .click();
    await page
      .getByLabel("Agregar nota", { exact: true })
      .fill("Avance documentado");
    await page
      .getByRole("button", { name: "Guardar nota", exact: true })
      .click();
    const blocked = await call(
      "/boards/" + b.id + "/cards/" + card.id,
      "PUT",
      {},
    );
    assert.equal(blocked.status, 403);
    const moved = await call("/cards/" + card.id + "/move", "POST", {
      columnId: b.columns[1].id,
      version: updated.body.version,
    });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    const state = await page.evaluate(() =>
      fetch("/api/snapshot").then((r) => r.json()),
    );
    const current = state.boards.find((x) => x.id === b.id).allCards[0];
    assert.equal(current.links[0].date, "");
    assert.equal(current.notes.length, 1);
    assert.equal(current.history.at(-1).actor, "Documentación");
    assert.deepEqual(errors, []);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page
      .getByRole("heading", { name: "Integración verificada", exact: true })
      .waitFor();
    await page.screenshot({ path: "work/online-mobile.png" });
    console.log(
      "Frontend, PostgreSQL, alta, tarjeta sin responsable, asistencia deshabilitada, notas, permisos y fecha por etapa OK",
    );
  } catch (e) {
    await page.screenshot({ path: "work/online-error.png" });
    console.log(errors);
    console.log(await page.locator("[role=alert]").allTextContents());
    throw e;
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
    await prisma.$executeRawUnsafe("DROP SCHEMA " + schema + " CASCADE");
    await prisma.$disconnect();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
