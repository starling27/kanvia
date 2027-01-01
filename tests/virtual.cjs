const fs = require("node:fs");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright-core");
const argon2 = require("argon2");
require("dotenv").config();
require("../backend/test-safety").assertLocalTestSource();
const schema = "virtual_" + randomUUID().replaceAll("-", "");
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
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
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
  const close = () =>
    page.getByRole("button", { name: "Cerrar", exact: true }).last().click();
  try {
    await prisma.user.update({
      where: { id: "initial-admin" },
      data: {
        active: true,
        mustChangePassword: false,
        passwordHash: await argon2.hash("test-virtual-password"),
      },
    });
    await page.goto(origin);
    await page.getByLabel("Usuario", { exact: true }).fill("jefferson");
    await page
      .getByLabel("Contraseña", { exact: true })
      .fill("test-virtual-password");
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await page
      .getByRole("heading", { name: "Crea el primer tablero", exact: true })
      .waitFor();
    const board = (
      await call("/boards", "POST", {
        name: "Virtuales",
        columns: [
          { name: "Pruebas", stageType: "OTHER", allowVirtualAssignees: true },
          { name: "Desarrollo", stageType: "IN_PROGRESS" },
        ],
        lanes: ["Normal", "Importante", "Posterior"],
      })
    ).body;
    board.columns.sort((a, b) => a.position - b.position);
    await call("/people", "POST", { name: "Developer", weeklyHours: 40 });
    const ops = (
      await call("/people", "POST", {
        name: "Equipo Operaciones",
        kind: "VIRTUAL",
      })
    ).body;
    await page.reload();
    await page
      .getByRole("heading", { name: "Virtuales", exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Responsables", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Crear responsable", exact: true })
      .click();
    await page.getByLabel("Nombre", { exact: true }).fill("Equipo QA");
    await page
      .getByLabel("Tipo de responsable", { exact: true })
      .selectOption("VIRTUAL");
    assert.equal(
      await page
        .getByLabel("Capacidad semanal (horas)", { exact: true })
        .count(),
      0,
    );
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await page
      .getByRole("table", { name: "Responsables", exact: true })
      .waitFor();
    const qaRow = page
      .getByRole("row")
      .filter({
        has: page.getByRole("button", { name: "Equipo QA", exact: true }),
      });
    assert.match(await qaRow.innerText(), /No aplica · Virtual/);
    await close();
    await page
      .getByRole("button", { name: "Configurar Desarrollo", exact: true })
      .click();
    assert.equal(
      await page
        .getByLabel("Permitir responsables virtuales", { exact: true })
        .isDisabled(),
      true,
    );
    await close();
    await page
      .getByRole("button", { name: "Añadir tarjeta", exact: true })
      .first()
      .click();
    await page
      .getByLabel("Nombre de la tarjeta", { exact: true })
      .fill("Validación externa");
    await page.getByLabel("Complejidad (horas)", { exact: true }).fill("100");
    await page
      .getByLabel("Añadir responsable", { exact: true })
      .fill("Equipo QA");
    await page
      .locator(".choices")
      .getByRole("button", { name: /Equipo QA/ })
      .click();
    await page
      .getByLabel("Fecha de compromiso de Equipo QA", { exact: true })
      .fill("2027-01-10");
    await page
      .getByLabel("Añadir responsable", { exact: true })
      .fill("Developer");
    assert.equal(
      await page
        .locator(".choices")
        .getByRole("button", { name: /Developer/ })
        .count(),
      0,
    );
    await page
      .getByLabel("Añadir responsable", { exact: true })
      .fill("Equipo Operaciones");
    await page
      .locator(".choices")
      .getByRole("button", { name: /Equipo Operaciones/ })
      .click();
    await page
      .getByLabel("Fecha de compromiso de Equipo Operaciones", { exact: true })
      .fill("2027-01-12");
    assert.equal(await page.getByLabel(/Horas de /).count(), 0);
    await page
      .getByRole("button", { name: "Crear tarjeta", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Validación externa", exact: true })
      .waitFor();
    await page
      .getByLabel("Filtrar responsable", { exact: true })
      .selectOption("__unassigned__");
    await page
      .getByRole("heading", { name: "Validación externa", exact: true })
      .waitFor();
    const snapshot = (await call("/snapshot")).body;
    let card = snapshot.boards[0].allCards[0];
    assert.equal(card.links.length, 2);
    assert.ok(
      card.links.every((a) => a.kind === "VIRTUAL" && a.hours === null),
    );
    await page
      .getByRole("heading", { name: "Validación externa", exact: true })
      .click();
    assert.equal(
      await page
        .getByRole("button", { name: "Recomendar responsable", exact: true })
        .count(),
      0,
    );
    assert.match(await page.getByRole("dialog").innerText(), /Virtual/);
    await page
      .getByLabel("Etapa", { exact: true })
      .selectOption(board.columns[1].id);
    await page
      .getByRole("button", { name: "Mover tarjeta", exact: true })
      .click();
    assert.equal(
      await page
        .getByRole("button", {
          name: "No, conservar responsables",
          exact: true,
        })
        .isDisabled(),
      true,
    );
    await close();
    assert.equal(
      (await call("/snapshot")).body.boards[0].allCards[0].columnId,
      board.columns[0].id,
    );
    // Cancel retains the detail dialog. Try the edit form path as well.
    await page
      .getByRole("button", { name: "Editar tarjeta", exact: true })
      .click();
    await page
      .getByLabel("Columna", { exact: true })
      .selectOption(board.columns[1].id);
    await page
      .getByRole("button", { name: "Guardar cambios", exact: true })
      .click();
    assert.equal(
      await page
        .getByRole("button", {
          name: "No, conservar responsables",
          exact: true,
        })
        .isDisabled(),
      true,
    );
    await page
      .getByRole("button", { name: "Sí, limpiar responsables", exact: true })
      .click();
    await page.getByRole("dialog").last().waitFor({ state: "hidden" });
    card = (await call("/snapshot")).body.boards[0].allCards[0];
    assert.equal(card.links.length, 0);
    assert.equal(card.totalHours, 100);
    assert.equal(card.history[0].people[0].kind, "VIRTUAL");
    assert.equal(card.history[0].people[0].date, "2027-01-10");
    // Archive an external assignment, then make its person unavailable before restoring.
    const archived = (
      await call(`/boards/${board.id}/cards`, "POST", {
        name: "Restaurar externa",
        totalHours: 10,
        columnId: board.columns[0].id,
        laneId: board.lanes[0].id,
        assignments: [{ personId: ops.id }],
        clientIds: [],
      })
    ).body;
    const retired = await call(`/cards/${archived.id}/archive`, "POST", {
      version: archived.version,
      archived: true,
    });
    assert.equal(retired.status, 200);
    assert.equal(
      (
        await call(`/admin/structure/people/${ops.id}/archive`, "POST", {
          archived: true,
        })
      ).status,
      200,
    );
    await page.reload();
    await page
      .getByRole("heading", { name: "Virtuales", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Archivo", exact: true }).click();
    const row = page
      .getByRole("dialog")
      .locator(".notice")
      .filter({ has: page.getByText("Restaurar externa", { exact: true }) });
    await row.getByRole("button", { name: "Restaurar", exact: true }).click();
    await page
      .getByRole("heading", {
        name: "Responsables virtuales al restaurar",
        exact: true,
      })
      .waitFor();
    await close();
    assert.ok(
      (await prisma.card.findUnique({ where: { id: archived.id } })).archivedAt,
    );
    await row.getByRole("button", { name: "Restaurar", exact: true }).click();
    await page
      .getByRole("button", {
        name: "Retirar virtuales y restaurar",
        exact: true,
      })
      .click();
    await page.getByRole("heading", { name: "Archivo", exact: true }).waitFor();
    assert.equal(
      await prisma.assignment.count({ where: { cardId: archived.id } }),
      0,
    );
    assert.equal(
      (await prisma.card.findUnique({ where: { id: archived.id } })).archivedAt,
      null,
    );
    await close();
    const longName = "Validación externa " + "A".repeat(135);
    const description = "Primer paso\n" + "B".repeat(240) + "\nÚltimo paso";
    const clients = await Promise.all(["Cliente A", "Cliente B"].map(async name =>
      (await call("/clients", "POST", { name })).body
    ));
    await prisma.card.update({
      where: { id: card.id },
      data: {
        name: longName, description, jira: "QA-123",
        clients: { create: clients.map(client => ({ clientId: client.id })) },
      },
    });
    await page.reload();
    const tile = page.locator(`[data-card="${card.id}"]`);
    await tile.waitFor();
    const colors = () => page.locator(".band .lane:nth-child(2)").evaluateAll(
      lanes => lanes.map(lane => getComputedStyle(lane).backgroundColor)
    );
    assert.deepEqual(await colors(), ["rgb(255, 255, 255)", "rgb(238, 241, 247)", "rgb(255, 255, 255)"]);
    assert.equal(await tile.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(228, 239, 255)");
    const normalHeight = (await tile.boundingBox()).height;
    await page.getByRole("button", { name: "Vista compacta" }).click();
    assert.ok((await tile.boundingBox()).height < normalHeight);
    assert.equal(await tile.locator("h3").getAttribute("title"), longName);
    assert.ok(await tile.locator("h3").evaluate(el => el.scrollWidth > el.clientWidth));
    assert.equal(await tile.locator(".tag").count(), 2);
    assert.equal(await tile.locator(".cardjira").innerText(), "QA-123");
    assert.equal(await tile.locator(".ages, .taskhours").count(), 0);
    assert.ok(await tile.locator(".due").isVisible());
    await page.screenshot({ path: "work/dense-board.png" });
    await page.getByLabel("Filtrar responsable").selectOption("__unassigned__");
    assert.equal(await tile.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(228, 239, 255)");
    const secondLane = board.lanes.find(lane => lane.position === 1);
    assert.equal((await call("/admin/structure/lanes/" + board.lanes[0].id, "PATCH", { position: 1 })).status, 200);
    assert.equal((await call("/admin/structure/lanes/" + secondLane.id, "PATCH", { position: 0 })).status, 200);
    await page.reload();
    await tile.waitFor();
    assert.equal(await tile.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)");
    await page
      .getByRole("heading", { name: longName, exact: true })
      .click();
    const detail = page.getByRole("dialog");
    assert.equal(await detail.getByRole("heading", { name: longName, exact: true }).count(), 1);
    assert.equal(await detail.locator(".card-description p").innerText(), description);
    await detail.getByRole("button", { name: "Notas", exact: true }).click();
    assert.equal(await detail.locator(".card-description p").innerText(), description);
    await detail.getByRole("button", { name: "Historial", exact: true }).click();
    fs.mkdirSync("work", { recursive: true });
    await page.screenshot({ path: "work/virtual-history.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await page
        .getByRole("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await page.screenshot({ path: "work/virtual-history-mobile.png" });
    assert.deepEqual(errors, []);
    console.log(
      "Virtuales: catálogo, fechas, filtros, movimientos, cancelación, restauración e historial: OK",
    );
  } catch (e) {
    fs.mkdirSync("work", { recursive: true });
    await page.screenshot({ path: "work/virtual-error.png" });
    console.log(await page.locator("body").innerText());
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
