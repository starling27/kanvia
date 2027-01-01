const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildWorld } = require("./world");
const { createBoardTools } = require("./board-tools");

test("arma el mundo con refs cortas, JIRA heredado y notas", () => {
  const at = new Date("2026-12-20T10:00:00Z");
  const world = buildWorld(
    [
      {
        id: "b",
        name: "Pagos",
        jira: "PAG-1",
        columns: [{ id: "c", name: "Bloqueado", stageType: "BLOCKED" }],
        cards: [
          {
            id: "uuid",
            name: "Tarea",
            jira: null,
            description: "",
            columnId: "c",
            createdAt: at,
            totalHours: "8.00",
            clients: [{ client: { name: "Banco" } }],
            assignments: [
              {
                personId: "p",
                person: { name: "Ana" },
                hours: "8.00",
                dueDate: new Date("2026-12-22"),
              },
            ],
            events: [
              {
                type: "NOTE",
                createdAt: at,
                sequence: 1,
                data: { text: "Espera" },
              },
            ],
          },
        ],
      },
    ],
    [{ name: "Ana", weeklyHours: 40 }],
    new Date("2026-12-30T12:00:00Z"),
  );
  const [card] = world.cards;
  assert.equal(card.ref, "T1");
  assert.equal(card.jira, "PAG-1");
  assert.equal(card.meaning, "bloqueada");
  assert.equal(card.stageDays, 10);
  assert.equal(card.assignees[0].overdue, true);
  assert.deepEqual(card.notes, [{ at: "2026-12-20", text: "Espera" }]);
  assert.deepEqual(card.clients, ["Banco"]);
  assert.deepEqual(world.boards[0].columns, ["Bloqueado"]);
  assert.equal(world.boards[0].name, "Pagos");
});

test("el código propio y único es la referencia de la tarjeta", () => {
  const card = (id, jira) => ({
    id,
    jira,
    name: id,
    description: "",
    columnId: "c",
    createdAt: new Date(),
    totalHours: null,
    clients: [],
    assignments: [],
    events: [],
  });
  const world = buildWorld(
    [
      {
        name: "P",
        jira: null,
        columns: [{ id: "c", name: "Hacer", stageType: "BACKLOG" }],
        cards: [card("a", "ABC-100-09"), card("b", "X-1"), card("c", "X-1")],
      },
    ],
    [],
  );
  assert.deepEqual(
    world.cards.map((c) => c.ref),
    ["ABC-100-09", "T2", "T3"],
  );
});

test("las referencias automáticas no colisionan con códigos reales presentes o posteriores", async () => {
  const card = (id, jira) => ({
    id,
    jira,
    name: id,
    description: "",
    columnId: "c",
    createdAt: new Date(),
    totalHours: null,
    clients: [],
    assignments: [],
    events: [],
  });
  const world = buildWorld(
    [
      {
        name: "Prueba",
        columns: [{ id: "c", name: "Inicio", stageType: "BACKLOG" }],
        cards: [
          card("sin-jira", null),
          card("propia", "T1"),
          card("duplicada", "t2"),
          card("duplicada-2", "T2"),
        ],
      },
    ],
    [],
  );
  const refs = world.cards.map((c) => c.ref.toLowerCase());
  assert.equal(new Set(refs).size, world.cards.length);
  assert.equal(world.cards.find((c) => c.id === "propia").ref, "T1");
  assert.equal(refs.includes("t2"), false);
  const { tools } = createBoardTools(world);
  for (const c of world.cards) {
    const actual = await tools.ver_tarjeta.execute({ ref: c.ref });
    assert.equal(actual.nombre, c.name);
  }
});
