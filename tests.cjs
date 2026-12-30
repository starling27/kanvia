const { chromium } = require("playwright-core");
const { pathToFileURL } = require("url");
const path = require("path");
const assert = require("node:assert/strict");
const url = pathToFileURL(
  path.resolve(process.argv[2] || "dist/Kanvia.html"),
).href;
async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    locale: "es-CO",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  page.setDefaultTimeout(3000);
  const $ = (s) => page.locator(s),
    text = (s) => page.getByText(s, { exact: true }),
    btn = (s) => page.getByRole("button", { name: s, exact: true }),
    label = (s) => page.getByLabel(s, { exact: true }),
    click = (s) => btn(s).last().click();
  const data = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("kanvia-local-v1")));
  async function drag(from, to, after = false) {
    const a = await from.boundingBox(),
      b = await to.boundingBox();
    await page.mouse.move(a.x + 21, a.y + 21);
    await page.mouse.down();
    await page.mouse.move(
      b.x + b.width / 2,
      b.y + (after ? b.height - 25 : 20),
      { steps: 14 },
    );
    await page.mouse.up();
    await page.waitForTimeout(150);
  }
  try {
    await page.goto(url);
    await $(".card").first().waitFor();
    assert.equal(await $(".column").count(), 7);
    await drag($(".card").first(), $(".lane").nth(1).locator(".card").first());
    assert.equal(
      await $(".lane").nth(1).locator("h3").first().innerText(),
      "Factura #9321",
    );
    await drag(
      $(".lane").nth(1).locator(".card").first(),
      $(".lane").nth(1).locator(".card").nth(1),
      true,
    );
    assert.equal(
      await $(".lane").nth(1).locator("h3").nth(1).innerText(),
      "Factura #9321",
    );
    await page.reload();
    await text("Factura #9321").click();
    assert.equal(await $("input[type=date]").count(), 2);
    await click("Cancelar");
    console.log("Arrastre, orden y recarga OK");
    await click("Nuevo tablero");
    await label("Nombre del tablero").fill("Operaciones");
    await label("Columna 1").fill("Solicitudes");
    await click("Añadir columna");
    await label("Columna 4").fill("Archivado");
    await click("Crear tablero");
    await text("Operaciones").waitFor();
    assert.equal(await $(".column").count(), 4);
    await click("Añadir columna");
    await $("dialog input").fill("Prueba de columna");
    await click("Crear columna");
    await click("Opciones de Prueba de columna");
    await click("Mover a la izquierda");
    assert.equal(
      await $(".coltitle h2").nth(3).innerText(),
      "Prueba de columna",
    );
    await click("Opciones de Prueba de columna");
    await click("Eliminar columna");
    await click("Eliminar");
    assert.equal(await $(".column").count(), 4);
    console.log("Tablero y columnas OK");
    await click("Nueva tarjeta");
    await label("Nombre de la tarjeta").fill("Pedido de prueba");
    await label("Descripción").fill("Caso con dos clientes");
    await click("Crear tarjeta");
    await $(".error").waitFor();
    async function add(what, value) {
      const input = label("Añadir " + what);
      await input.fill(value);
      await input.press("Enter");
    }
    await add("cliente", "Taller Tres");
    await label("Añadir cliente").click();
    await $("dialog .choices").getByText("PC Smart").click();
    await add("responsable", "Paula Vera");
    await add("responsable", "Carlos Ruiz");
    await label("Fecha de compromiso de Paula Vera").fill("2031-07-10");
    await label("Fecha de compromiso de Carlos Ruiz").fill("2031-07-12");
    await click("Crear tarjeta");
    await text("Pedido de prueba").waitFor();

    const cells = (row) => $(".band").nth(row).locator(".lane");
    assert.equal(await cells(2).first().locator(".card").count(), 1);
    await drag($(".card").first(), cells(1).first());
    assert.equal(await cells(1).first().locator(".card").count(), 1);
    await drag($(".card").first(), cells(0).nth(2));
    assert.equal(await cells(0).nth(2).locator(".card").count(), 1);
    await click("Carriles");
    await click("Añadir carril");
    await label("Carril 4").fill("Cuando sea posible");
    await btn("Subir prioridad").last().click();
    await label("Carril 1").fill("Crítica");
    await click("Guardar cambios");
    assert.deepEqual(await $(".priority strong").allInnerTexts(), [
      "Crítica",
      "Importante",
      "Cuando sea posible",
      "Normal",
    ]);
    await text("Crítica").click();
    assert.equal(await $(".card").count(), 0);
    await text("Crítica").click();
    await click("Añadir tarjeta en Archivado, Importante");
    assert.equal(
      await label("Prioridad").locator("option:checked").innerText(),
      "Importante",
    );
    await click("Cancelar");
    console.log(
      "Prioridad vertical, cambio simultáneo, edición de carriles y alta contextual OK",
    );

    await page.reload();
    await text("Pedido de prueba").waitFor();
    const db = await data(),
      t = db.boards[1].columns[2].cards[0];
    assert.equal(t.lane, db.boards[1].lanes[0].id);
    assert.equal(t.clients.length, 2);
    assert.deepEqual(
      t.links.map((l) => l.date),
      ["2031-07-10", "2031-07-12"],
    );
    console.log("Creación en línea y fechas independientes OK");
    await click("Filtros");
    await label("Prioridad").selectOption({ label: "Crítica" });
    await label("Cliente").selectOption({ label: "PC Smart" });
    await label("Responsable").selectOption({ label: "Carlos Ruiz" });
    await click("Ver 1 tarjeta");
    assert.equal(await $(".due").innerText(), "12 jul 2031");
    await $(".filter").click();
    await label("Cliente").selectOption({ label: "Papelería 1A" });
    await click("Ver 0 tarjetas");
    assert.equal(await $(".card").count(), 0);
    await click("Limpiar filtros");
    assert.equal(await $(".card").count(), 1);
    await click("Clientes");
    await $("dialog .diritem")
      .filter({ hasText: "PC Smart" })
      .locator("button")
      .first()
      .click();
    assert.equal(await $(".results").count(), 2);
    assert.equal(await $(".results .card").count(), 3);
    await $("dialog .card").last().click();
    await label("Descripción").fill("Edición desde consulta");
    await click("Guardar cambios");
    await text("Edición desde consulta").first().waitFor();
    await click("Cerrar");
    await click("Responsables");
    await $("dialog .diritem")
      .filter({ hasText: "Carlos Ruiz" })
      .locator("button")
      .first()
      .click();
    assert.equal(await $(".results").count(), 2);
    assert.equal(await $(".results .due").last().innerText(), "12 jul 2031");
    await $(".results .resulttitle").first().click();
    await text("Gestión de pagos").waitFor();
    assert.equal(await $(".card").count(), 4);
    await click("Limpiar filtros");
    console.log("Filtros simples, combinados y globales OK");
    await click("Ayuda y datos");
    const download = page.waitForEvent("download");
    await click("Descargar copia");
    const path = await (await download).path();
    await click("Cerrar");
    await click("Opciones del tablero");
    await click("Eliminar tablero");
    await click("Eliminar");
    assert.equal((await data()).boards.length, 1);
    await click("Ayuda y datos");
    await $("input[type=file]").setInputFiles(path);
    await click("Restaurar");
    assert.equal((await data()).boards.length, 2);
    console.log("Copias y restauración OK");
    await page.setViewportSize({ width: 390, height: 844 });
    await click("Tableros");
    await text("Operaciones").click();
    await click("Responsables");
    await click("Nuevo responsable");
    await $("dialog input").fill("Sonia Ruiz");
    await click("Crear responsable");
    await text("Sonia Ruiz").waitFor();
    await click("Cerrar");
    await click("Vista compacta");
    await text("Pedido de prueba").click();
    await label("Columna").selectOption({ label: "Archivado" });
    await label("Prioridad").selectOption({ label: "Normal" });
    await click("Guardar cambios");
    assert.equal(
      (await data()).boards[1].columns[3].cards[0].name,
      "Pedido de prueba",
    );
    assert.equal(
      (await data()).boards[1].columns[3].cards[0].lane,
      (await data()).boards[1].lanes[3].id,
    );
    console.log("Flujo móvil OK");
    await page.reload();
    await page.setViewportSize({ width: 1280, height: 850 });
    await click("Tableros");
    await text("Gestión de pagos").click();
    await $(".search input").fill("Jumbo");
    await page.waitForTimeout(150);
    const visible = await $(".card").first().boundingBox();
    assert.ok(visible.x > 0 && visible.x + visible.width <= 1280);
    assert.equal(await $(".card").count(), 1);
    await $(".search input").fill("sin resultado 975767");
    await click("Ver todas");
    await click("Vista compacta");
    await page.setViewportSize({ width: 1440, height: 850 });
    await page.waitForTimeout(120);
    const last = await $(".column").last().boundingBox();
    assert.ok(last.x + last.width <= 1440);
    await click("Vista normal");
    console.log("Búsqueda fuera de pantalla y vista compacta OK");
    const touch = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      locale: "es-CO",
    });
    await touch.goto(url);
    await touch.locator(".handle").first().waitFor();
    const client = await touch.context().newCDPSession(touch);
    const grip = await touch.locator(".handle").first().boundingBox();
    async function finger(type, x, y) {
      await client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
    }
    await finger("touchStart", grip.x + 9, grip.y + 9);
    await finger("touchMove", 377, 352);
    await touch.waitForFunction(
      () => document.querySelector(".panel").scrollLeft > 300,
      undefined,
      { timeout: 3500 },
    );
    await finger("touchMove", 140, 348);
    await finger("touchEnd");
    await touch.waitForTimeout(220);
    const moved = await touch
      .locator(".lane")
      .nth(1)
      .locator("h3")
      .allInnerTexts();
    assert.ok(moved.includes("Factura #9321"), moved.join(","));
    console.log("Arrastre táctil y desplazamiento automático OK");

    const original = await data();
    original.version = 1;
    for (const board of original.boards) {
      delete board.lanes;
      for (const col of board.columns) for (const c of col.cards) delete c.lane;
    }
    await page.evaluate(
      (obj) => localStorage.setItem("kanvia-local-v1", JSON.stringify(obj)),
      original,
    );
    await page.reload();
    await $(".band").last().waitFor();
    assert.equal(await $(".band").last().locator(".card").count(), 14);
    assert.equal(await $(".band").first().locator(".card").count(), 0);
    console.log("Migración de tableros sin carriles OK");
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(errors);
    await page.screenshot({ path: "error.png" });
    throw e;
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
