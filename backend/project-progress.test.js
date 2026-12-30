const { test } = require("node:test");
const assert = require("node:assert/strict");
const { projectProgress } = require("./application/project-progress");
const now = new Date("2026-12-29T12:00:00Z");
const col = (id, stageType) => ({ id, name: id, stageType });
const event = (id, at, sequence = 1) => ({
  type: "MOVED",
  createdAt: new Date(at),
  sequence,
  data: { column: { id, name: id }, people: [] },
});
const card = (id, hours, columnId, extra = {}) => ({
  id,
  name: id,
  totalHours: hours,
  columnId,
  createdAt: new Date("2026-12-20T12:00:00Z"),
  assignments: [],
  events: [],
  ...extra,
});
test("el avance pondera terminadas, ignora archivo y distingue atraso de bloqueo", () => {
  const result = projectProgress(
    {
      columns: [
        col("done", "DONE"),
        col("work", "IN_PROGRESS"),
        col("blocked", "BLOCKED"),
      ],
      cards: [
        card("a", 90, "work", {
          assignments: [
            {
              personId: "p",
              person: { name: "Persona" },
              dueDate: new Date("2026-12-28"),
              completedAt: null,
            },
          ],
        }),
        card("b", 10, "done"),
        card("c", 900, "done", { archivedAt: now }),
        card("d", 0, "blocked"),
      ],
    },
    now,
  );
  assert.equal(result.progress, 33.33); // Sin estimación positiva en d: modo conteo.
  assert.equal(result.blockedCards, 1);
  assert.equal(result.overdueCards, 1);
  assert.equal(result.totalCards, 3);
  assert.equal(
    projectProgress(
      {
        columns: [col("done", "DONE"), col("work", "IN_PROGRESS")],
        cards: [card("a", 90, "work"), card("b", 10, "done")],
      },
      now,
    ).progress,
    10,
  );
});
test("días de ejecución suman visitas y la fecha de hoy no está vencida", () => {
  const result = projectProgress(
    {
      columns: [col("work", "IN_PROGRESS"), col("blocked", "BLOCKED")],
      cards: [
        card("a", 10, "work", {
          events: [
            event("work", "2026-12-20T12:00:00Z"),
            event("blocked", "2026-12-22T12:00:00Z", 2),
            event("work", "2026-12-28T12:00:00Z", 3),
          ],
          assignments: [
            {
              personId: "p",
              person: { name: "Persona" },
              dueDate: new Date("2026-12-29"),
            },
          ],
        }),
      ],
    },
    now,
  );
  assert.equal(result.cards[0].stageDays, 1);
  assert.equal(result.cards[0].executionDays, 3);
  assert.equal(result.cards[0].ageDays, 9);
  assert.equal(result.overdueCards, 0);
  assert.equal(projectProgress({ columns: [], cards: [] }, now).progress, null);
});
