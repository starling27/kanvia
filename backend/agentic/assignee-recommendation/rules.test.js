const { test } = require("node:test");
const assert = require("node:assert/strict");
const { rankCandidates, resultSchema, inputSchema } = require("./rules");

const open = (hours, stageType = "IN_PROGRESS") => ({
  hours,
  card: { column: { stageType } },
});
const person = (name, weeklyHours, assignments = [], clients = []) => ({
  id: name,
  name,
  weeklyHours,
  assignments,
  specialities: clients.map((clientId) => ({ clientId })),
});
const card = { totalHours: 20, clients: [{ clientId: "c" }] };

test("ordena por capacidad, afinidad y semanas proyectadas", () => {
  const result = rankCandidates(card, [
    person("sin-capacidad", null, [], ["c"]),
    person("cargada", 40, [open(100)]),
    person("libre", 40),
    person("afin", 40, [open(200)], ["c"]),
  ]);
  resultSchema.parse(result);
  assert.deepEqual(
    result.candidates.map((c) => c.id),
    ["afin", "libre", "cargada", "sin-capacidad"],
  );
  assert.equal(result.candidates[1].weeks, 1);
  assert.equal(result.candidates.at(-1).weeks, null);
});

test("lo que está en etapas terminadas no cuenta como carga", () => {
  const [ana] = rankCandidates(card, [
    person("ana", 40, [open(30, "DONE"), open(0.1), open(0.2), open(null)]),
  ]).candidates;
  assert.equal(ana.assignedHours, 0.3);
  assert.equal(ana.missingEstimates, 1);
});

test("por defecto no se pide explicación", () => {
  assert.equal(inputSchema.parse({}).explain, false);
  assert.throws(() => inputSchema.parse({ otro: 1 }));
});
