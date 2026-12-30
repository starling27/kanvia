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
    viewport: { width: 1440, height: 955 },
    locale: "es-CO",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  page.setDefaultTimeout(3500);
  const $ = (s) => page.locator(s),
    text = (s) => page.getByText(s, { exact: true }),
    btn = (s) => page.getByRole("button", { name: s, exact: true }),
    label = (s) => page.getByLabel(s, { exact: true }),
    click = (s) => btn(s).last().click();
  const data = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("kanvia-local-v1")));
  const shot = async (name) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(80);
    await page.screenshot({ path: name + ".png" });
  };
  try {
    await page.goto(url);
    await click("Flujo acumulado");
    await shot("flow");
    await click("Aprobación");
    assert.equal(await $(".queue>.row").count(), 3);
    await click("Aprobación");
    assert.equal(await $(".legendtotal strong").last().innerText(), "14");
    await click("Día anterior");
    await click("Día siguiente");
    await label("Periodo del flujo").selectOption("7");
    await label("Incluir ejemplos").uncheck();
    assert.equal(await $(".emptyflow").count(), 1);
    await label("Incluir ejemplos").check();
    await page.setViewportSize({ width: 390, height: 844 });
    await shot("flow-mobile");
    await click("Cerrar");
    await page.setViewportSize({ width: 1440, height: 955 });
    await text("Factura #2745").click();
    await click("Línea de tiempo");
    await shot("timeline");
    await click("Cerrar");
    await click("Vista compacta");
    await shot("compact-age");
    console.log("Gráfico, navegación y ejemplos OK");
    const start = Date.now(),
      day = 86400000;
    const advance = (n) => page.clock.setFixedTime(new Date(start + n * day));
    await advance(0);
    await click("Nuevo tablero");
    await label("Nombre del tablero").fill("Tiempos");
    await click("Crear tablero");
    await click("Nueva tarjeta");
    await label("Nombre de la tarjeta").fill("Tarjeta de prueba");
    await label("Añadir responsable").fill("Laura Gómez");
    await label("Añadir responsable").press("Enter");
    await label("Fecha de compromiso de Laura Gómez").fill("2032-01-20");
    await click("Crear tarjeta");
    const card = async () =>
      (await data()).boards[1].columns.flatMap((c) => c.cards)[0];
    assert.equal((await card()).history[0].at, start);
    await advance(1);
    await $(".card").click();
    await label("Prioridad").selectOption({ label: "Urgente" });
    await label("Añadir responsable").fill("Carlos Ruiz");
    await label("Añadir responsable").press("Enter");
    await label("Fecha de compromiso de Carlos Ruiz").fill("2032-02-01");
    await click("Guardar cambios");
    await advance(2.5);
    await $(".card").click();
    await label("Columna").selectOption({ label: "En proceso" });
    await click("Quitar a Laura Gómez");
    await click("Guardar cambios");
    await advance(5);
    await $(".card").click();
    await label("Columna").selectOption({ label: "Pendiente" });
    await click("Guardar cambios");
    await advance(6.75);
    await page.reload();
    await $(".card").waitFor();
    const h = (await card()).history;
    assert.equal(h.length, 4);
    assert.deepEqual(
      h.map((e) => e.people.length),
      [1, 2, 1, 1],
    );
    assert.deepEqual(
      h.map((e) => e.lane.name),
      ["Normal", "Urgente", "Urgente", "Urgente"],
    );
    assert.equal(await $(".ages span").first().innerText(), "6 d total");
    assert.equal(await $(".ages span").last().innerText(), "1 d en etapa");
    await $(".card").click();
    await click("Línea de tiempo");
    assert.equal(await $(".events li").count(), 4);
    assert.equal(await $(".stay b").first().innerText(), "4 d 6 h");
    assert.equal(await $(".stay b").last().innerText(), "2 d 12 h");
    assert.equal(await $(".stay small").first().innerText(), "2 visitas");
    await click("Cerrar");
    console.log(
      "Reingreso, edad, acumulados, cambios de responsables y carril OK",
    );
    await click("Flujo acumulado");
    const checkCounts = async (expected) =>
      assert.deepEqual(await $(".legenditem b").allInnerTexts(), expected);
    await checkCounts(["1", "0", "0"]);
    await click("Día anterior");
    await click("Día anterior");
    await click("Día anterior");
    await checkCounts(["0", "1", "0"]);
    await click("Cerrar");
    await $(".card").click();
    await click("Eliminar");
    await click("Eliminar");
    await page.reload();
    await click("Flujo acumulado");
    await checkCounts(["0", "0", "0"]);
    await click("Día anterior");
    await checkCounts(["1", "0", "0"]);
    console.log("Reconstrucción diaria y borrado sin alterar el pasado OK");
    const legacy = await data();
    legacy.version = 2;
    await page.evaluate(
      (obj) => localStorage.setItem("kanvia-local-v1", JSON.stringify(obj)),
      legacy,
    );
    await page.reload();
    await click("Tableros");
    await text("Gestión de pagos").click();
    await $(".card").first().click();
    await click("Línea de tiempo");
    assert.equal(await $(".timewarn").count(), 1);
    assert.equal(await $(".events li").count(), 1);
    const migrated = (await data()).boards[0].columns[0].cards[0];
    await advance(9);
    await page.reload();
    await $(".card").first().waitFor();
    assert.equal(
      (await data()).boards[0].columns[0].cards[0].history[0].at,
      migrated.history[0].at,
    );
    console.log(
      "Migración sin historial y conservación de la fecha inicial OK",
    );
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(errors);
    await shot("flow-error");
    throw e;
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
