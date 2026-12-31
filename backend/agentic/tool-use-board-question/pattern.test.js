const { test } = require("node:test");
const assert = require("node:assert/strict");
const { world } = require("../lab/world");
const { fakeRun, callTool } = require("../lab/fake-run");
const { createBoardTools } = require("../shared/board-tools");
const { askBoard, answerGate, parseTextCall, MAX_STEPS } = require("./pattern");

const search = (filters, options) =>
  createBoardTools(world, options).tools.buscar_tarjetas.execute(filters);
const refs = (result) => result.tarjetas.map((t) => t.ref);

test("las vencidas de una persona no incluyen lo que venció para otra", async () => {
  const r = await search({ responsable: "carmen", soloVencidas: true });
  assert.deepEqual(refs(r), ["T2", "T5"]);
});

test("un nombre inexistente avisa en vez de parecer cero tarjetas", async () => {
  const r = await search({ responsable: "Carmen Vidales" });
  assert.match(r.error, /No existe/);
  assert.ok(r.disponibles.includes("Carmen Vidal"));
  const mute = await search(
    { responsable: "Carmen Vidales" },
    { actionableErrors: false },
  );
  assert.equal(mute.total, 0);
});

test("corrige y avisa cuando las fechas contradicen lo vencido", async () => {
  const r = await search({
    responsable: "Carmen",
    soloVencidas: true,
    venceDesde: world.today,
  });
  assert.equal(r.total, 2);
  assert.match(r.aviso, /venceDesde/);
});

test("la búsqueda parcial ordena por palabras compartidas", async () => {
  const r = await search({ texto: "certificado de pruebas vencido" });
  assert.equal(refs(r)[0], "T7");
  assert.match(r.aviso, /algunas/);
});

test("la carga excluye lo cumplido y lo terminado", async () => {
  const r = await createBoardTools(world).tools.consultar_carga.execute({
    responsable: "Carmen",
  });
  assert.equal(r.personas[0].horasPendientes, 25);
  assert.equal(r.personas[0].vencidas, 2);
});

test("consulta, responde y entrega las tarjetas como evidencia", async () => {
  const run = await fakeRun([
    callTool("buscar_tarjetas", { responsable: "Carmen", soloVencidas: true }),
    "Vencidas: T2 y T5.",
  ]);
  const r = await askBoard("¿Qué tiene vencido Carmen?", world)(run);
  assert.equal(r.explanation, "Vencidas: T2 y T5.");
  assert.deepEqual(
    r.evidence.map((c) => c.ref),
    ["T2", "T5"],
  );
  assert.equal(run.trace[0].tools[0].name, "buscar_tarjetas");
});

test("no muestra respuestas sin consulta ni tarjetas no consultadas", async () => {
  const guess = await askBoard("?", world)(await fakeRun(["Carmen va bien."]));
  assert.equal(guess.aiUsed, false);
  assert.match(guess.aiNote, /sin consultar/);
  const invented = await askBoard(
    "?",
    world,
  )(
    await fakeRun([
      callTool("buscar_tarjetas", {
        responsable: "Carmen",
        soloVencidas: true,
      }),
      "Vencidas: T2 y T99.",
    ]),
  );
  assert.match(invented.aiNote, /T99/);
  assert.equal(invented.evidence.length, 2);
});

test("el bucle respeta el máximo de pasos y el cupo", async () => {
  const forever = Array(20).fill(callTool("consultar_carga", {}));
  const run = await fakeRun(forever);
  await askBoard("?", world)(run);
  assert.equal(run.trace.length, MAX_STEPS);
  const poor = await fakeRun(forever, 2);
  await assert.rejects(askBoard("?", world)(poor), (e) => e.unavailable);
  assert.equal(poor.trace.length, 2);
});

test("si ninguna consulta funcionó, manda el error y no el texto", async () => {
  const run = await fakeRun([
    callTool("buscar_tarjetas", { responsable: "Carmen Vidales" }),
    "No tiene tarjetas vencidas.",
  ]);
  const r = await askBoard("?", world)(run);
  assert.equal(r.aiUsed, false);
  assert.equal(r.explanation, null);
  assert.match(r.aiNote, /No existe la persona "Carmen Vidales"/);
});

test("filtra por las columnas del usuario, incluidas las vacías", async () => {
  const own = {
    ...world,
    boards: [{ name: "Pagos", columns: ["Pruebas QA"] }],
  };
  const run = (f) => createBoardTools(own).tools.buscar_tarjetas.execute(f);
  assert.equal((await run({ columna: "pruebas qa" })).total, 0);
  assert.match(
    (await run({ columna: "Revisión" })).error,
    /No existe la columna/,
  );
  assert.equal((await run({ columna: "Bloqueado" })).total, 1);
});

test("una llamada escrita como texto la ejecuta el código", async () => {
  for (const written of [
    'buscar_tarjetas(significado="bloqueada")',
    'buscar_tarjetas{significado:<|"|>bloqueada<|"|>}',
  ]) {
    const run = await fakeRun([written, "Bloqueada: T1."]);
    const r = await askBoard("?", world)(run);
    assert.equal(r.explanation, "Bloqueada: T1.");
    assert.equal(run.trace[1].tools[0].name, "buscar_tarjetas");
  }
});

test("no ejecuta texto que no sea una herramienta válida", () => {
  const { tools } = createBoardTools(world);
  assert.equal(parseTextCall("borrar_tarjeta(ref=1)", tools), undefined);
  assert.equal(parseTextCall("Carmen va bien (creo).", tools), undefined);
  assert.equal(
    parseTextCall('buscar_tarjetas(significado="otra")', tools),
    undefined,
  );
});

test("una columna pedida como tablero se corrige", async () => {
  const r = await search({ tablero: "Bloqueado" });
  assert.equal(r.total, 1);
  assert.match(r.aviso, /es una columna/);
});

test("ignora fechas que la pregunta no pidió", async () => {
  const today = {
    responsable: "Carmen",
    venceDesde: world.today,
    venceHasta: world.today,
  };
  const free = await search(today, { question: "¿Cuándo vence lo de Carmen?" });
  assert.equal(free.total, 4);
  const asked = await search(today, { question: "¿Qué vence hoy?" });
  assert.equal(asked.total, 0);
});

test("un código de tarea que contiene T04 no es una cita inventada", () => {
  assert.equal(answerGate("Bloqueada ABC-100-T04.", new Set(), 1), undefined);
  assert.match(answerGate("Bloqueada T04.", new Set(), 1), /T04/);
});

test("un código que no existe en ninguna tarjeta es inventado", () => {
  const known = JSON.stringify(world.cards);
  assert.equal(answerGate("Espera a PAG-87.", new Set(), 1, known), undefined);
  assert.match(answerGate("Ver PAG-999.", new Set(), 1, known), /PAG-999/);
});
