const fs = require("node:fs");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright-core");
const argon2 = require("argon2");
require("dotenv").config();
require("../backend/test-safety").assertLocalTestSource();
const schema = "projects_" + randomUUID().replaceAll("-", "");
const db = new URL(process.env.DATABASE_URL);
db.searchParams.set("schema", schema);
process.env.DATABASE_URL = db.toString();
execFileSync(
  process.execPath,
  [require.resolve("prisma/build/index.js"), "migrate", "deploy"],
  { env: process.env, stdio: "pipe" },
);
const { app, prisma } = require("../backend/server");
async function main() {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  process.env.APP_ORIGIN = origin;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const originalFetch = global.fetch,
    originalKey = process.env.OPENAI_API_KEY;
  const call = (path, method = "GET", body) =>
    page.evaluate(
      async ({ path, method, body }) => {
        const r = await fetch("/api" + path, {
          method,
          headers: { "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        return {
          status: r.status,
          body: r.status === 204 ? null : await r.json(),
        };
      },
      { path, method, body },
    );
  try {
    await prisma.user.update({
      where: { id: "initial-admin" },
      data: {
        active: true,
        mustChangePassword: false,
        passwordHash: await argon2.hash("prueba-proyectos-segura"),
      },
    });
    await page.goto(origin);
    await page.getByLabel("Usuario", { exact: true }).fill("jefferson");
    await page
      .getByLabel("Contraseña", { exact: true })
      .fill("prueba-proyectos-segura");
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await page
      .getByRole("heading", { name: "Crea el primer tablero", exact: true })
      .waitFor();
    const primary = await call("/boards", "POST", {
      name: "Daily del equipo",
      columns: ["Pendiente", "En proceso"],
      lanes: ["Normal"],
    });
    assert.equal(primary.status, 201);
    assert.equal(primary.body.type, "PRIMARY");
    const person = (
      await call("/people", "POST", { name: "Desarrollador", weeklyHours: 40 })
    ).body;
    const general = await call(
      "/boards/" + primary.body.id + "/cards",
      "POST",
      {
        name: "Actividad general",
        jira: "PROY-123",
        description: "Proyecto",
        totalHours: 100,
        columnId: primary.body.columns[0].id,
        laneId: primary.body.lanes[0].id,
        assignments: [],
        clientIds: [],
      },
    );
    assert.equal(general.status, 201);
    await page.reload();
    await page.getByRole("button", { name: "Tablero", exact: true }).click();
    await page
      .getByLabel("Nombre del tablero", { exact: true })
      .fill("Proyecto técnico");
    await page
      .getByLabel("Tipo de tablero", { exact: true })
      .selectOption("SECONDARY");
    await page.getByLabel("JIRA del tablero", { exact: true }).fill("proy-123");
    assert.equal(
      await page.getByLabel("Columna 3", { exact: true }).inputValue(),
      "Bloqueado",
    );
    await page
      .getByRole("button", { name: "Crear tablero", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Proyecto técnico", exact: true })
      .waitFor();
    await page
      .getByRole("button", {
        name: "Actividad general: Actividad general · Daily del equipo",
        exact: true,
      })
      .waitFor();
    let snapshot = (await call("/snapshot")).body;
    const board = snapshot.boards.find((b) => b.name === "Proyecto técnico");
    assert.equal(board.jira, "PROY-123");
    assert.equal(board.type, "SECONDARY");
    assert.deepEqual(
      board.columns.map((c) => c.stageType),
      ["BACKLOG", "IN_PROGRESS", "BLOCKED", "DONE"],
    );
    const create = async (name, hours, index, assigned) => {
      const r = await call("/boards/" + board.id + "/cards", "POST", {
        name,
        description: "",
        totalHours: hours,
        columnId: board.columns[index].id,
        laneId: board.lanes[0].id,
        assignments: assigned
          ? [{ personId: person.id, hours, dueDate: "2020-01-01" }]
          : [],
        clientIds: [],
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return r.body;
    };
    const pending = await create("Pendiente técnica", 30, 0, false);
    const ordered = (await call("/boards")).body;
    assert.deepEqual(ordered.map(b => b.id), [primary.body.id, board.id]);
    assert.ok(ordered.every(b => b.orderSince));
    const active = await create("Trabajo técnico", 50, 1, true);
    const blocked = await create("Dependencia externa", 10, 2, false);
    const done = await create("Cierre técnico", 10, 3, true);
    await call("/cards/" + active.id + "/notes", "POST", {
      text: "Esperando revisión del cliente. No hay nueva fecha aprobada.",
    });
    let report = await call("/boards/" + board.id + "/analyze", "POST", {});
    assert.equal(report.status, 200);
    assert.equal(report.body.progress, 10);
    assert.equal(report.body.aiUsed, false);
    assert.equal(report.body.overdueCards, 1);
    assert.equal(report.body.blockedCards, 1);
    assert.equal(
      (await call("/boards/" + primary.body.id + "/analyze", "POST", {}))
        .status,
      400,
    );
    await page.reload();
    await page
      .getByRole("heading", { name: "Trabajo técnico", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Vista compacta" }).click();
    const activeTile = page.locator(`[data-card="${active.id}"]`);
    assert.ok(await activeTile.locator(".due.late").isVisible());
    assert.ok(await activeTile.locator(".avatar").isVisible());
    await page.getByRole("button", { name: "Vista normal" }).click();
    await page
      .getByLabel("Filtrar responsable", { exact: true })
      .selectOption("__unassigned__");
    assert.equal(
      await page
        .getByRole("heading", { name: "Trabajo técnico", exact: true })
        .count(),
      0,
    );
    await page
      .getByRole("heading", { name: "Pendiente técnica", exact: true })
      .waitFor();
    await page
      .getByLabel("Filtrar responsable", { exact: true })
      .selectOption("");
    await page
      .getByRole("heading", { name: "Trabajo técnico", exact: true })
      .click();
    await page
      .getByLabel("Etapa", { exact: true })
      .selectOption(board.columns[2].id);
    await page
      .getByRole("button", { name: "Mover tarjeta", exact: true })
      .click();
    await page
      .getByRole("heading", {
        name: "Responsables al cambiar de etapa",
        exact: true,
      })
      .waitFor();
    await page.mouse.click(1, 1);
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "No, conservar responsables", exact: true })
      .click();
    await page.getByRole("dialog").last().waitFor({ state: "hidden" });
    snapshot = (await call("/snapshot")).body;
    let current = snapshot.boards
      .find((b) => b.id === board.id)
      .allCards.find((c) => c.id === active.id);
    assert.equal(current.columnId, board.columns[2].id);
    assert.equal(current.links.length, 1);
    assert.equal(current.links[0].date, "");
    const source = await page
      .locator(`[data-card="${active.id}"]`)
      .boundingBox();
    const target = await page
      .locator(
        `[data-col="${board.columns[1].id}"][data-lane="${board.lanes[0].id}"]`,
      )
      .boundingBox();
    await page.mouse.move(source.x + 60, source.y + 30);
    await page.mouse.down();
    await page.mouse.move(target.x + 80, target.y + 90, { steps: 15 });
    await page.mouse.up();
    // startDrag suppresses the trailing click for 80 ms after releasing.
    await page.waitForTimeout(120);
    await page
      .getByRole("button", { name: "Sí, limpiar responsables", exact: true })
      .click();
    await page.getByRole("dialog").last().waitFor({ state: "hidden" });
    current = (await call("/snapshot")).body.boards
      .find((b) => b.id === board.id)
      .allCards.find((c) => c.id === active.id);
    assert.equal(current.links.length, 0);
    assert.equal(current.history.at(-1).people.length, 0);
    assert.equal(current.history.at(-2).people.length, 1);
    assert.equal(current.history.at(-1).actor, "Jefferson Barrera");
    assert.equal(
      (
        await call("/cards/" + active.id + "/move", "POST", {
          columnId: board.columns[3].id,
          version: 0,
          clearAssignees: true,
        })
      ).status,
      409,
    );
    await prisma.aiBudget.update({
      where: { id: "main" },
      data: {
        enabled: true,
        provider: "openai",
        model: "gpt-4.1-mini",
        remainingCalls: 2,
      },
    });
    process.env.OPENAI_API_KEY = "test-only";
    let calls = 0;
    global.fetch = async (url, options) => {
      if (!String(url).startsWith("https://api.openai.com/"))
        return originalFetch(url, options);
      calls++;
      const input = JSON.parse(options.body);
      assert.ok(
        input.messages.some((m) =>
          String(m.content).includes("Esperando revisión del cliente"),
        ),
      );
      if (calls === 2)
        assert.ok(
          input.messages.some((m) =>
            String(m.content).includes("Problemas detectados"),
          ),
        );
      return new Response(
        JSON.stringify({
          id: "mock",
          object: "chat.completion",
          created: 1,
          model: "gpt-4.1-mini",
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content:
                  calls === 1
                    ? "Borrador de riesgo"
                    : "Informe revisado. Riesgo: medio. Bloqueo y compromiso pendiente.",
              },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 20, completion_tokens: 20, total_tokens: 40 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };
    await page
      .getByRole("button", { name: "Analizar proyecto", exact: true })
      .click();
    // Las reglas responden solas; el modelo solo al pedir la explicación.
    await page.getByRole("heading", { name: "Riesgo medio" }).waitFor();
    assert.equal(calls, 0);
    await page
      .getByRole("button", { name: "Explicar con IA", exact: true })
      .click();
    await page.getByText("Informe revisado. Riesgo: medio. Bloqueo y compromiso pendiente.", { exact: true }).waitFor();
    assert.equal(calls, 2);
    assert.equal(
      (await prisma.aiBudget.findUnique({ where: { id: "main" } }))
        .remainingCalls,
      0,
    );
    assert.equal(
      await page
        .getByRole("table", { name: "Tareas del proyecto", exact: true })
        .locator("tbody tr")
        .count(),
      4,
    );
    fs.mkdirSync("work", { recursive: true });
    await page.screenshot({ path: "work/project-analysis.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await page
        .getByRole("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await page.screenshot({ path: "work/project-analysis-mobile.png" });
    await page
      .getByRole("button", { name: "Cerrar", exact: true })
      .last()
      .click();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page
      .getByRole("button", { name: "Patrones agénticos", exact: true })
      .click();
    const patterns = page.getByRole("dialog").last();
    // Tool use y ReAct con un guion: la red es simulada; bucle, consultas y validación son reales.
    const script = [];
    global.fetch = async (url, options) => {
      if (!String(url).startsWith("https://api.openai.com/"))
        return originalFetch(url, options);
      const next = script.shift();
      const step = typeof next === "function" ? next(options.body) : next;
      const text = typeof step === "string";
      return new Response(
        JSON.stringify({
          id: "mock",
          object: "chat.completion",
          created: 1,
          model: "gpt-4.1-mini",
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: text ? step : null,
                ...(text
                  ? {}
                  : {
                      tool_calls: [
                        {
                          id: "call_" + script.length,
                          type: "function",
                          function: {
                            name: step[0],
                            arguments: JSON.stringify(step[1]),
                          },
                        },
                      ],
                    }),
              },
              finish_reason: text ? "stop" : "tool_calls",
            },
          ],
          usage: { prompt_tokens: 20, completion_tokens: 20, total_tokens: 40 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };
    await patterns
      .getByLabel("Pregunta", { exact: true })
      .fill("¿Qué está bloqueado?");
    await patterns
      .getByRole("button", { name: "Preguntar", exact: true })
      .click();
    await patterns.getByText(/Asistencia IA pausada/).waitFor();
    await prisma.aiBudget.update({
      where: { id: "main" },
      data: { remainingCalls: 5 },
    });
    script.push(
      ["buscar_tarjetas", { significado: "bloqueada" }],
      "Está bloqueada Dependencia externa.",
    );
    await patterns
      .getByRole("button", { name: "Preguntar", exact: true })
      .click();
    await patterns
      .getByText("Está bloqueada Dependencia externa.", { exact: true })
      .first()
      .waitFor();
    assert.equal(
      await patterns
        .getByRole("list", { name: "Tarjetas consultadas", exact: true })
        .getByRole("listitem")
        .count(),
      1,
    );
    await patterns.getByText(/Ver cómo lo hizo: 2 pasos/).click();
    await patterns.getByText("buscar_tarjetas", { exact: true }).waitFor();
    await page.screenshot({ path: "work/patterns-ask.png" });
    // La respuesta llega en Markdown: se dibuja, y nada de lo que traiga se ejecuta.
    await prisma.aiBudget.update({
      where: { id: "main" },
      data: { remainingCalls: 5 },
    });
    script.push(
      ["buscar_tarjetas", { significado: "bloqueada" }],
      [
        "Hay **una** bloqueada:",
        "",
        "| Tarjeta | Estado | Horas pendientes | Responsable de la tarea |",
        "| :--- | :---: | ---: | :--- |",
        "| Dependencia externa | bloqueada | 12 | Desarrollador |",
        "",
        "- [ver más](https://ejemplo.invalid/x)",
        "- ![pixel](https://ejemplo.invalid/p.png)",
        "",
        '<img src=x onerror="window.inyectado=1">',
      ].join("\n"),
    );
    await patterns
      .getByRole("button", { name: "Preguntar", exact: true })
      .click();
    const answer = patterns.locator(".answer.notice");
    await answer.getByRole("table").waitFor();
    assert.equal(await answer.getByRole("cell").count(), 4);
    assert.equal(await answer.locator("strong").innerText(), "una");
    assert.equal(await answer.locator("a, img").count(), 0);
    assert.match(await answer.innerText(), /ver más/);
    assert.equal(await page.evaluate(() => window.inyectado), undefined);
    await page.screenshot({ path: "work/patterns-markdown.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await patterns.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await page.screenshot({ path: "work/patterns-markdown-mobile.png" });
    await page.setViewportSize({ width: 1440, height: 1000 });
    // El resto del recorrido parte del cupo que había antes de esta consulta.
    await prisma.aiBudget.update({
      where: { id: "main" },
      data: { remainingCalls: 3 },
    });
    await patterns
      .getByRole("button", { name: "Tarjeta detenida", exact: true })
      .click();
    await patterns
      .getByLabel("Tarjeta por investigar")
      .selectOption(active.id);
    let ref;
    const quote = "Esperando revisión del cliente";
    script.push(
      (body) => {
        ref = String(body).match(/detenida la tarjeta (T\d+)/)[1];
        return ["ver_tarjeta", { ref }];
      },
      () => [
        "entregar_diagnostico",
        {
          causaRef: ref,
          explicacion: "Espera la revisión del cliente.",
          faltante: "revisión",
          evidencias: [{ ref, cita: quote }],
          accion: "Pedir la revisión.",
        },
      ],
    );
    await patterns
      .getByRole("button", { name: "Investigar causa", exact: true })
      .click();
    await patterns
      .locator(".cause-summary")
      .getByRole("heading", { name: "Trabajo técnico", exact: true })
      .waitFor();
    await patterns
      .getByRole("list", { name: "Cómo se llega a la causa", exact: true })
      .getByText("“" + quote + "”", { exact: true })
      .waitFor();
    await patterns.getByText("Qué hacer primero: Pedir la revisión.").waitFor();
    await page.screenshot({ path: "work/patterns-stalled.png" });
    await patterns
      .getByRole("button", { name: "Pregúntale al tablero", exact: true })
      .click();
    assert.equal(
      await patterns.getByLabel("Pregunta", { exact: true }).inputValue(),
      "¿Qué está bloqueado?",
    );
    await patterns
      .getByRole("list", { name: "Tarjetas consultadas", exact: true })
      .waitFor();
    await patterns
      .getByRole("button", { name: "Tarjeta detenida", exact: true })
      .click();
    await patterns.locator(".cause-summary").waitFor();
    assert.equal(
      await patterns.getByLabel("Tarjeta por investigar").inputValue(),
      active.id,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await patterns.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await page.screenshot({ path: "work/patterns-stalled-mobile.png" });
    await page.setViewportSize({ width: 1440, height: 1000 });
    assert.equal(
      (await prisma.aiBudget.findUnique({ where: { id: "main" } }))
        .remainingCalls,
      1,
    );
    await patterns
      .getByRole("button", { name: "Riesgo del proyecto", exact: true })
      .click();
    await patterns.getByLabel("Tablero secundario").selectOption(board.id);
    await patterns.getByRole("heading", { name: "Riesgo medio" }).waitFor();
    await page.screenshot({ path: "work/patterns-risk.png" });
    await patterns
      .getByRole("button", { name: "Asignación de responsable", exact: true })
      .click();
    const options = patterns
      .getByLabel("Tarjeta sin responsable y con horas")
      .locator("option");
    if ((await options.count()) > 1) {
      await patterns
        .getByLabel("Tarjeta sin responsable y con horas")
        .selectOption({ index: 1 });
      await patterns
        .getByRole("button", { name: "Recomendar responsable", exact: true })
        .click();
      await patterns
        .getByRole("button", { name: "Elegir y revisar asignación" })
        .first()
        .waitFor();
    } else console.log("Sin tarjetas sin responsable en este recorrido");
    await page.screenshot({ path: "work/patterns-assignee.png" });
    await patterns
      .getByRole("button", { name: "Cerrar", exact: true })
      .first()
      .click();
    await page
      .getByRole("button", {
        name: "Actividad general: Actividad general · Daily del equipo",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", { name: "Proyecto técnico", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Proyecto técnico", exact: true })
      .waitFor();
    // Editing also asks; closing only the question preserves the draft.
    await page
      .getByRole("heading", { name: "Cierre técnico", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Editar tarjeta", exact: true })
      .click();
    await page
      .getByLabel("Columna", { exact: true })
      .selectOption(board.columns[1].id);
    await page
      .getByLabel("Descripción", { exact: true })
      .fill("Edición con cambio de etapa");
    await page
      .getByRole("button", { name: "Guardar cambios", exact: true })
      .click();
    await page
      .getByRole("dialog", {
        name: "Responsables al cambiar de etapa",
        exact: true,
      })
      .getByRole("button", { name: "Cerrar", exact: true })
      .click();
    assert.equal(
      await page.getByLabel("Descripción", { exact: true }).inputValue(),
      "Edición con cambio de etapa",
    );
    assert.equal(
      (await prisma.card.findUnique({ where: { id: done.id } })).version,
      0,
    );
    await page
      .getByRole("button", { name: "Guardar cambios", exact: true })
      .click();
    await page
      .getByRole("button", { name: "No, conservar responsables", exact: true })
      .click();
    await page.getByRole("dialog").last().waitFor({ state: "hidden" });
    const edited = await prisma.card.findUnique({
      where: { id: done.id },
      include: { assignments: true },
    });
    assert.equal(edited.description, "Edición con cambio de etapa");
    assert.equal(edited.columnId, board.columns[1].id);
    assert.equal(edited.assignments.length, 1);
    assert.equal(edited.assignments[0].dueDate, null);
    // API permissions use the same rules as the browser.
    await prisma.user.update({
      where: { id: "initial-admin" },
      data: { role: "DOCUMENTATION", personId: person.id },
    });
    assert.equal(
      (await call("/boards/" + board.id + "/analyze", "POST", {})).status,
      403,
    );
    assert.equal(
      (await call("/agentic/ask", "POST", { question: "¿Qué hay?" })).status,
      403,
    );
    assert.equal(
      (await call("/cards/" + active.id + "/diagnose", "POST", {})).status,
      403,
    );
    assert.equal(
      (
        await call("/cards/" + active.id + "/move", "POST", {
          columnId: board.columns[2].id,
          version: current.version,
          clearAssignees: true,
        })
      ).status,
      403,
    );
    const docMove = await call("/cards/" + done.id + "/move", "POST", {
      columnId: board.columns[0].id,
      version: edited.version,
      clearAssignees: true,
    });
    assert.equal(docMove.status, 200);
    assert.equal(
      await prisma.assignment.count({ where: { cardId: done.id } }),
      0,
    );
    assert.deepEqual(errors, []);
    console.log(
      "Tableros principales/secundarios, JIRA, filtros, decisiones de responsables, historial, permisos y reflexión IA con cuota: OK",
    );
  } catch (e) {
    fs.mkdirSync("work", { recursive: true });
    await page.screenshot({ path: "work/projects-error.png" });
    console.log(errors);
    console.log(await page.locator("body").innerText());
    throw e;
  } finally {
    global.fetch = originalFetch;
    if (originalKey) process.env.OPENAI_API_KEY = originalKey;
    else delete process.env.OPENAI_API_KEY;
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
