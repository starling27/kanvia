const { test } = require("node:test");
const assert = require("node:assert/strict");
const { world } = require("../lab/world");
const { fakeRun, callTool } = require("../lab/fake-run");
const {
  diagnoseCard,
  diagnosisErrors,
  MAX_STEPS,
  MAX_NUDGES,
} = require("./pattern");

const read = (ref) => callTool("ver_tarjeta", { ref });
const good = {
  causaRef: "T7",
  explicacion: "T1 espera a T4, y T4 espera el certificado de T7.",
  faltante: "responsable",
  evidencias: [
    { ref: "T1", cita: "Detenida hasta que PAG-87 publique" },
    { ref: "T4", cita: "certificado del ambiente de pruebas está vencido" },
    { ref: "T7", cita: "nadie la ha retomado" },
  ],
  accion: "Asignar T7.",
};
const submit = (changes) =>
  callTool("entregar_diagnostico", { ...good, ...changes });
const check = (changes, opened, warned) =>
  diagnosisErrors({ ...good, ...changes }, world, new Set(opened), warned).join(
    "\n",
  );

test("acepta la cadena completa y calcula los hechos en código", async () => {
  const run = await fakeRun([read("T1"), read("T4"), read("T7"), submit()]);
  const r = await diagnoseCard("T1", world)(run);
  assert.equal(r.diagnosis.causa.ref, "T7");
  assert.ok(r.diagnosis.hechos.includes("No tiene responsable."));
  assert.deepEqual(
    r.path.map((c) => c.ref),
    ["T1", "T4", "T7"],
  );
});

test("no acepta una causa sin leer, terminada o con citas inventadas", () => {
  assert.match(check({}, ["T1"]), /No has leído T7/);
  assert.match(
    check({ causaRef: "T6", evidencias: [] }, ["T6"]),
    /ya está terminada/,
  );
  assert.match(
    check({ evidencias: [{ ref: "T7", cita: "falló el servidor" }] }, ["T7"]),
    /no aparece en T7/,
  );
});

test("obliga a seguir la pista: código JIRA o palabra que falta", () => {
  const atT1 = { causaRef: "T1", evidencias: [good.evidencias[0]] };
  assert.match(check(atT1, ["T1"]), /ver_tarjeta con ref "T4"/);
  const atT4 = { causaRef: "T4", evidencias: good.evidencias.slice(0, 2) };
  assert.match(
    check({ ...atT4, faltante: "certificado válido" }, ["T1", "T4"]),
    /ver_tarjeta con ref "T7"/,
  );
});

test("una mención ya leída se advierte una sola vez", () => {
  const atT1 = { causaRef: "T1", evidencias: [good.evidencias[0]] };
  const warned = new Set();
  assert.match(check(atT1, ["T1", "T4"], warned), /sigue abierta/);
  assert.equal(check(atT1, ["T1", "T4"], warned), "");
});

test("causaRef debe coincidir con el último eslabón", () => {
  assert.match(
    check({ causaRef: "T4", faltante: "" }, ["T1", "T4", "T7"]),
    /última evidencia es de T7/,
  );
});

test("si el modelo se detiene, el código lo devuelve al trabajo", async () => {
  const run = await fakeRun([
    read("T1"),
    "¿Quieres que siga con PAG-87?",
    [read("T4"), read("T7")],
    submit(),
  ]);
  const r = await diagnoseCard("T1", world)(run);
  assert.equal(r.diagnosis.causa.ref, "T7");
});

test("sin diagnóstico válido termina con lo que alcanzó a leer", async () => {
  const lazy = await fakeRun([read("T1"), ...Array(20).fill("No sé.")]);
  const r = await diagnoseCard("T1", world)(lazy);
  assert.equal(r.aiUsed, false);
  assert.deepEqual(
    r.path.map((c) => c.ref),
    ["T1"],
  );
  assert.equal(lazy.trace.length, 2 + MAX_NUDGES);
  const stubborn = await fakeRun(Array(30).fill(submit()));
  await diagnoseCard("T1", world)(stubborn);
  assert.equal(stubborn.trace.length, MAX_STEPS);
});

test("una causa sin responsable no se descarta por parecido de palabras", () => {
  const errors = check({ faltante: "certificado de producción y pruebas" }, [
    "T1",
    "T4",
    "T7",
  ]);
  assert.equal(errors, "");
});
