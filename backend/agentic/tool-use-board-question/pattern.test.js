const { test } = require("node:test");
const assert = require("node:assert/strict");
const { world } = require("../lab/world");
const { buildWorld } = require("../shared/world");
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
  // Las vueltas del bucle más el intento final de redactar.
  assert.equal(run.trace.length, MAX_STEPS + 1);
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

// Mundo mínimo con un tablero principal y el proyecto de una de sus tarjetas.
function relatedWorld(mainCards = 2) {
  const card = (id, jira, columnId = "c") => ({
    id,
    jira,
    name: id,
    description: "",
    columnId,
    createdAt: new Date(),
    totalHours: null,
    clients: [],
    assignments: [],
    events: [],
  });
  const columns = [
    { id: "c", name: "Inicio", stageType: "BACKLOG", position: 0 },
    { id: "d", name: "Fin", stageType: "DONE", position: 1 },
  ];
  return buildWorld(
    [
      {
        name: "Principal",
        type: "PRIMARY",
        columns,
        cards: Array.from({ length: mainCards }, (_, i) =>
          card("p" + i, "ABC-" + (i + 1)),
        ),
      },
      {
        name: "ABC-1 · Proyecto",
        type: "SECONDARY",
        jira: "abc-1",
        columns,
        cards: [card("t1", "ABC-1-01"), card("t2", null, "d")],
      },
    ],
    [],
  );
}
const related = (world, question) => createBoardTools(world, { question }).tools;

test("sabe qué tarjeta principal tiene tablero secundario y cuál no", async () => {
  const tools = related(relatedWorld(), "¿cuáles no tienen tablero secundario?");
  const sin = await tools.buscar_tarjetas.execute({
    tieneTableroSecundario: false,
  });
  assert.deepEqual(refs(sin), ["ABC-2"]);
  assert.equal(sin.tarjetas[0].tableroSecundario, "no tiene");
  const con = await tools.buscar_tarjetas.execute({
    tieneTableroSecundario: true,
  });
  assert.deepEqual(con.tarjetas[0].tableroSecundario, [
    { nombre: "ABC-1 · Proyecto", tareas: 2, terminadas: 1 },
  ]);
});

test("el código del proyecto encuentra también sus tareas", async () => {
  const tools = related(relatedWorld(), "tareas de ABC-1");
  const r = await tools.buscar_tarjetas.execute({ jira: "ABC-1" });
  assert.equal(r.total, 3);
});

test("ignora el filtro de proyecto si la pregunta no habla de proyectos", async () => {
  const tools = related(relatedWorld(), "¿qué está pendiente?");
  const r = await tools.buscar_tarjetas.execute({
    tieneTableroSecundario: false,
  });
  assert.equal(r.total, 4);
  assert.match(r.aviso, /tieneTableroSecundario/);
});

test("si no caben en detalle, lista las restantes sin perder ninguna", async () => {
  const world = relatedWorld(30);
  const { tools, seen } = createBoardTools(world);
  const r = await tools.buscar_tarjetas.execute({ tablero: "Principal" });
  assert.equal(r.total, 30);
  assert.equal(r.tarjetas.length + r.restantes.length, 30);
  assert.equal(seen.size, 30);
});

test("lista los tableros con su tipo y avance", async () => {
  const { tools } = createBoardTools(relatedWorld());
  const r = await tools.consultar_tableros.execute({ tipo: "secundario" });
  assert.deepEqual(r.tableros, [
    {
      nombre: "ABC-1 · Proyecto",
      tipo: "secundario",
      jira: "abc-1",
      tarjetas: 2,
      terminadas: 1,
    },
  ]);
});

test("la última vuelta va sin herramientas y, si queda en blanco, se reintenta redactar", async () => {
  const run = await fakeRun([
    callTool("consultar_tableros", {}),
    "",
    "Hay un proyecto.",
  ]);
  const r = await askBoard("¿qué proyectos hay?", relatedWorld())(run);
  assert.equal(r.explanation, "Hay un proyecto.");
});
