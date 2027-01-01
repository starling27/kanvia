const { test } = require("node:test");
const assert = require("node:assert/strict");
const { reportGate } = require("./gate");
const { explainRisk } = require("./agent");
const { createRun } = require("../shared/run");

const report = { board: { id: "t" }, cards: [{ id: "k1" }], progress: 10 };
const risk = { level: "alto" };
const good = "Riesgo: alto. Avance 10%. La tarjeta [k1] está bloqueada.";

test("el gate acepta un informe verificable", () => {
  assert.equal(reportGate(good, report, risk), undefined);
});

test("el gate entiende el nivel escrito con negritas de Markdown", () => {
  for (const line of ["**Riesgo**: alto", "**Riesgo:** alto", "Riesgo: **alto**"])
    assert.equal(reportGate(line + ". Avance 10%. [k1]", report, risk), undefined);
  assert.match(reportGate("**Riesgo**: bajo", report, risk), /Riesgo: alto/);
});

test("el gate dice exactamente qué está mal", () => {
  const feedback = reportGate(
    "Riesgo: bajo. Avance 80%. Ver [inventada].",
    report,
    risk,
  );
  assert.match(feedback, /inventada/);
  assert.match(feedback, /80%/);
  assert.match(feedback, /Riesgo: alto/);
});

const runWith = async (answers, quota = 10) => {
  let calls = 0;
  const run = createRun({
    model: "simulado",
    maxOutputTokens: 100,
    reserve: async () => calls < quota,
    generate: async () => ({
      text: answers[calls++],
      usage: { totalTokens: 5 },
    }),
    timeoutMs: 1000,
  });
  return { run, result: await explainRisk(report, risk)(run) };
};

test("una sola llamada si el borrador pasa el gate", async () => {
  const { run, result } = await runWith([good]);
  assert.equal(result.corrected, false);
  assert.equal(run.trace.length, 1);
});

test("una corrección como máximo y luego quedan las reglas", async () => {
  const fixed = await runWith(["Riesgo: bajo", good]);
  assert.equal(fixed.result.corrected, true);
  const failed = await runWith(["mal", "mal", good]);
  assert.equal(failed.result.aiUsed, false);
  assert.equal(failed.run.trace.length, 2);
});

test("sin cupo para corregir se informa", async () => {
  await assert.rejects(runWith(["mal", good], 1), (e) => e.unavailable);
});
