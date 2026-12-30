const { test } = require("node:test");
const assert = require("node:assert/strict");
const { assessRisk, riskSchema } = require("./rules");

const card = (id, extra = {}) => ({
  id,
  name: id,
  stageType: "BACKLOG",
  stageDays: 0,
  assignments: [],
  ...extra,
});
const report = (cards, unknownStages = 0) => ({
  cards,
  totalCards: cards.length,
  unknownStages,
});
const level = (cards, unknown) => assessRisk(report(cards, unknown)).level;

test("niveles de riesgo y umbrales", () => {
  const overdue = {
    assignments: [{ name: "Ana", overdue: true, dueDate: "2026-12-01" }],
  };
  assert.equal(level([card("a", overdue)]), "alto");
  const blocked = (stageDays) => card("b", { stageType: "BLOCKED", stageDays });
  assert.equal(level([blocked(3)]), "alto");
  assert.equal(level([blocked(2)]), "medio");
  assert.equal(level([card("c", { stageType: "IN_PROGRESS" })]), "medio");
  assert.equal(level([card("d")]), "bajo");
  assert.equal(level([card("d")], 1), "indeterminado");
  assert.equal(level([]), "indeterminado");
});

test("los hallazgos cumplen el contrato y lo grave va primero", () => {
  const risk = riskSchema.parse(
    assessRisk(
      report([
        card("medio", { stageType: "IN_PROGRESS", stageDays: 7 }),
        card("alto", { stageType: "BLOCKED", stageDays: 9 }),
      ]),
    ),
  );
  assert.equal(risk.findings[0].cardId, "alto");
  assert.equal(risk.findings.filter((f) => f.cardId === "medio").length, 2);
});
