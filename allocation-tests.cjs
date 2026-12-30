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
    viewport: { width: 1280, height: 1060 },
    locale: "es-CO",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  page.setDefaultTimeout(3500);
  const $ = (s) => page.locator(s),
    label = (s) => page.getByLabel(s, { exact: true });
  const click = (s) =>
    page.getByRole("button", { name: s, exact: true }).last().click();
  const set = (s, x) => label(s).fill(x);
  const data = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("kanvia-local-v1")));
  const shot = async (name) => {
    await page.mouse.move(1, 1);
    await page.waitForTimeout(110);
    await page.screenshot({ path: name + ".png" });
  };
  const total = "Complejidad (horas)",
    jeff = "Horas de Jefferson",
    joel = "Horas de Joel";
  const record = async () =>
    (await data()).boards[1].columns.flatMap((c) => c.cards)[0];
  try {
    await page.goto(url);
    await click("Nuevo tablero");
    await set("Nombre del tablero", "Proyectos");
    await click("Crear tablero");
    await click("Nueva tarjeta");
    await set("Nombre de la tarjeta", "Integración del módulo de pagos");
    await set(
      "Descripción",
      "Configurar la integración y validar el ciclo de pago.",
    );
    await label("Prioridad").selectOption({ label: "Importante" });
    await set(total, "100");
    await set("Añadir cliente", "PC Smart");
    await label("Añadir cliente").press("Enter");
    for (const name of ["Jefferson", "Joel"]) {
      await set("Añadir responsable", name);
      await label("Añadir responsable").press("Enter");
      await set(
        "Fecha de compromiso de " + name,
        name === "Jefferson" ? "2027-01-18" : "2027-01-20",
      );
    }
    await set(jeff, "90");
    assert.match(await $(".allocationtitle").innerText(), /10 h sin asignar/);
    await set(joel, "20");
    await click("Crear tarjeta");
    assert.match(await $(".spliterror").innerText(), /Sobran 10 h/);
    assert.equal((await data()).boards[1].columns[0].cards.length, 0);
    await set(joel, "-10");
    assert.ok(await $(".spliterror").count());
    await set(joel, "10");
    assert.deepEqual(await $(".share").allInnerTexts(), ["90 %", "10 %"]);
    await click("Crear tarjeta");
    await page.reload();
    await $(".card").click();
    await $("dialog h2").click();
    await shot("hours");
    assert.deepEqual(await $(".share").allInnerTexts(), ["90 %", "10 %"]);
    await click("Guardar cambios");
    assert.equal((await record()).history.length, 1);
    console.log(
      "Complejidad 100 h, reparto 90/10, exceso, valores negativos y persistencia OK",
    );
    const base = Date.now();
    await page.clock.setFixedTime(new Date(base + 86400000));
    await $(".card").click();
    await label("Columna").selectOption({ label: "En proceso" });
    await click("Guardar cambios");
    await page.clock.setFixedTime(new Date(base + 2 * 86400000));
    await $(".card").click();
    await set(jeff, "70");
    await set(joel, "30");
    await click("Guardar cambios");
    await page.reload();
    await $(".card").click();
    await click("Línea de tiempo");
    await shot("hours-timeline");
    const history = (await record()).history;
    assert.deepEqual(
      history.map((e) => [
        e.column.name,
        e.totalHours,
        ...e.people.map((p) => p.hours),
      ]),
      [
        ["Pendiente", 100, 90, 10],
        ["En proceso", 100, 90, 10],
        ["En proceso", 100, 70, 30],
      ],
    );
    assert.equal(await $(".events li").count(), 3);
    assert.deepEqual(
      await $(".events li").first().locator(".eventshare").allInnerTexts(),
      ["90 h · 90 %", "10 h · 10 %"],
    );
    assert.deepEqual(
      await $(".events li").last().locator(".eventshare").allInnerTexts(),
      ["70 h · 70 %", "30 h · 30 %"],
    );
    assert.equal(await $(".stay small").last().innerText(), "1 visita");
    await click("Detalles");
    await set(total, "200");
    assert.deepEqual(await $(".share").allInnerTexts(), ["35 %", "15 %"]);
    await click("Guardar cambios");
    await page.reload();
    await $(".card").click();
    await click("Línea de tiempo");
    assert.equal(await $(".events li").count(), 4);
    assert.deepEqual(
      await $(".events li").last().locator(".eventshare").allInnerTexts(),
      ["70 h · 35 %", "30 h · 15 %"],
    );
    assert.deepEqual(
      await $(".events li").first().locator(".eventshare").allInnerTexts(),
      ["90 h · 90 %", "10 h · 10 %"],
    );
    console.log(
      "Movimiento, reasignación en la misma etapa, cambio exclusivo del total e historial inmutable OK",
    );
    await click("Detalles");
    await set(total, "0,3");
    await set(jeff, "0,2");
    await set(joel, "0.1");
    assert.deepEqual(await $(".share").allInnerTexts(), ["66,67 %", "33,33 %"]);
    await click("Guardar cambios");
    await click("Filtros");
    await label("Responsable").selectOption({ label: "Joel" });
    await click("Ver 1 tarjeta");
    assert.equal(await $(".filteredhours").innerText(), "0,1 h · 33,33 %");
    await page.setViewportSize({ width: 390, height: 844 });
    await $(".card").click();
    await shot("hours-mobile");
    assert.ok(
      await $("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
    );
    await click("Cerrar");
    await page.reload();
    await $(".card").click();
    assert.deepEqual(await $(".share").allInnerTexts(), ["66,67 %", "33,33 %"]);
    await click("Cerrar");
    console.log("Decimales, filtro de responsable y móvil OK");
    const legacy = await data();
    legacy.version = 3;
    for (const b of legacy.boards)
      for (const col of b.columns)
        for (const t of col.cards) {
          delete t.totalHours;
          t.links.forEach((l) => delete l.hours);
          t.history.forEach((e) => {
            delete e.totalHours;
            e.people.forEach((p) => delete p.hours);
          });
        }
    await page.evaluate(
      (d) => localStorage.setItem("kanvia-local-v1", JSON.stringify(d)),
      legacy,
    );
    await page.reload();
    await $(".card").click();
    await click("Línea de tiempo");
    assert.equal(await $(".events li").count(), 5);
    assert.equal(await $(".nohours").count(), 5);
    assert.equal((await data()).version, 4);
    assert.deepEqual(errors, []);
    console.log(
      "Migración de la versión 3 sin alterar las etapas ni estimar horas anteriores OK",
    );
  } catch (e) {
    console.error(errors);
    await shot("error-hours");
    throw e;
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
