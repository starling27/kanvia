const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
require("dotenv").config();
require("./test-safety").assertIsolatedTestDatabase();
const { PrismaClient } = require("@prisma/client");
const {
  saveCard,
  moveCard,
  lockColumns,
  reconcile,
} = require("./application/cards");
const prisma = new PrismaClient({
  transactionOptions: { maxWait: 15000, timeout: 15000 },
});
let board, person;
after(async () => {
  if (board)
    await prisma.$transaction(async (tx) => {
      const cards = await tx.card.findMany({
        where: { boardId: board.id },
        select: { id: true },
      });
      const ids = cards.map((c) => c.id);
      await tx.cardEvent.deleteMany({ where: { cardId: { in: ids } } });
      await tx.assignment.deleteMany({ where: { cardId: { in: ids } } });
      await tx.cardClient.deleteMany({ where: { cardId: { in: ids } } });
      await tx.card.deleteMany({ where: { boardId: board.id } });
      await tx.alert.deleteMany({ where: { column: { boardId: board.id } } });
      await tx.column.deleteMany({ where: { boardId: board.id } });
      await tx.lane.deleteMany({ where: { boardId: board.id } });
      await tx.board.delete({ where: { id: board.id } });
    });
  if (person) await prisma.person.delete({ where: { id: person.id } });
  await prisma.$disconnect();
});
test("permissions, stage commitments, concurrent edits and unique WIP alert", async () => {
  board = await prisma.board.create({
    data: {
      name: "Test " + randomUUID(),
      columns: {
        create: [
          { name: "Inicio", position: 0 },
          { name: "Pruebas", position: 1, wipLimit: 1 },
        ],
      },
      lanes: { create: { name: "Normal", position: 0 } },
    },
    include: { columns: { orderBy: { position: "asc" } }, lanes: true },
  });
  person = await prisma.person.create({ data: { name: "Prueba" } });
  const admin = { id: "initial-admin", role: "ADMIN" };
  const doc = {
    id: "test-documentation",
    role: "DOCUMENTATION",
    personId: person.id,
  };
  const input = {
    name: "Tarjeta",
    description: "",
    totalHours: 10,
    columnId: board.columns[0].id,
    laneId: board.lanes[0].id,
    assignments: [{ personId: person.id, hours: 10, dueDate: "2027-01-20" }],
    clientIds: [],
  };
  await assert.rejects(
    saveCard(prisma, doc, board.id, null, input),
    (e) => e.status === 403,
  );
  const card = await saveCard(prisma, admin, board.id, null, input);
  await assert.rejects(
    moveCard(prisma, { ...doc, personId: "unassigned" }, card.id, {
      columnId: board.columns[1].id,
      version: 0,
    }),
    (e) => e.status === 403,
  );
  const concurrent = await Promise.allSettled([
    moveCard(prisma, doc, card.id, {
      columnId: board.columns[1].id,
      version: 0,
    }),
    moveCard(prisma, doc, card.id, {
      columnId: board.columns[1].id,
      version: 0,
    }),
  ]);
  assert.equal(concurrent.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    concurrent.find((r) => r.status === "rejected").reason.status,
    409,
  );
  assert.equal(
    (await prisma.assignment.findFirst({ where: { cardId: card.id } })).dueDate,
    null,
  );
  assert.equal(
    await prisma.cardEvent.count({ where: { cardId: card.id, type: "MOVED" } }),
    1,
  );
  await Promise.all(
    [1, 2].map((n) =>
      saveCard(prisma, admin, board.id, null, {
        ...input,
        name: "Extra " + n,
        columnId: board.columns[1].id,
      }),
    ),
  );
  const alerts = await prisma.alert.findMany({
    where: { columnId: board.columns[1].id, resolvedAt: null },
  });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].count, 3);
  await prisma.$transaction(async (tx) => {
    await lockColumns(tx, [board.columns[1].id]);
    await tx.column.update({
      where: { id: board.columns[1].id },
      data: { wipLimit: 3 },
    });
    await reconcile(tx, [board.columns[1].id]);
  });
  assert.equal(
    await prisma.alert.count({
      where: { columnId: board.columns[1].id, resolvedAt: null },
    }),
    0,
  );
});
