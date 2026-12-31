const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
require("dotenv").config();
require("./test-safety").assertIsolatedTestDatabase();
const { app, prisma } = require("./server");
const { digest, randomToken } = require("./auth");
const { canManage } = require("./permissions");

const token = randomToken();
let boardId, personId;

after(async () => {
  await prisma.apiToken.deleteMany({ where: { tokenHash: digest(token) } });
  if (boardId) {
    const cards = await prisma.card.findMany({
      where: { boardId },
      select: { id: true },
    });
    const ids = cards.map((c) => c.id);
    await prisma.cardEvent.deleteMany({ where: { cardId: { in: ids } } });
    await prisma.assignment.deleteMany({ where: { cardId: { in: ids } } });
    await prisma.card.deleteMany({ where: { boardId } });
    await prisma.alert.deleteMany({ where: { column: { boardId } } });
    await prisma.column.deleteMany({ where: { boardId } });
    await prisma.lane.deleteMany({ where: { boardId } });
    await prisma.board.delete({ where: { id: boardId } });
  }
  if (personId) await prisma.person.delete({ where: { id: personId } });
  await prisma.$disconnect();
});

const call = (method, path) =>
  request(app)
    [method](path)
    .set("Authorization", "Bearer " + token);

test("la cuenta de servicio gestiona tableros y conserva el cumplimiento", async () => {
  await prisma.apiToken.create({
    data: { userId: "initial-service", tokenHash: digest(token) },
  });
  personId = (await prisma.person.create({ data: { name: "Prueba servicio" } }))
    .id;

  const board = await call("post", "/api/boards")
    .send({ name: "Servicio", columns: ["Inicio"], lanes: ["Normal"] })
    .expect(201);
  boardId = board.body.id;
  const columnId = board.body.columns[0].id;
  const laneId = board.body.lanes[0].id;

  const column = await call("post", `/api/admin/boards/${boardId}/columns`)
    .send({ name: "Fin" })
    .expect(201);
  await call("post", `/api/admin/boards/${boardId}/lanes`)
    .send({ name: "Urgente" })
    .expect(201);
  await call("patch", `/api/admin/structure/boards/${boardId}`)
    .send({ name: "Servicio renombrado" })
    .expect(200);
  await call("put", `/api/columns/${columnId}/wip`)
    .send({ wipLimit: 3 })
    .expect(200);
  await call("get", "/api/alerts").expect(200);

  const input = {
    name: "Tarjeta",
    description: "",
    totalHours: 4,
    columnId,
    laneId,
    assignments: [{ personId, hours: 4, dueDate: "2027-01-20" }],
    clientIds: [],
  };
  const card = await call("post", `/api/boards/${boardId}/cards`)
    .send(input)
    .expect(201);
  const assignment = await prisma.assignment.findFirstOrThrow({
    where: { cardId: card.body.id },
  });
  await call("post", `/api/admin/assignments/${assignment.id}/complete`)
    .send({ completed: true })
    .expect(200);
  await call("put", `/api/boards/${boardId}/cards/${card.body.id}`)
    .send({ ...input, name: "Tarjeta editada", version: 1 })
    .expect(200);
  const kept = await prisma.assignment.findFirstOrThrow({
    where: { cardId: card.body.id },
  });
  assert.ok(kept.completedAt);
  assert.equal(kept.completedBy, "initial-service");

  await call("post", `/api/cards/${card.body.id}/archive`)
    .send({ archived: true, version: 2 })
    .expect(200);
  await call("post", `/api/admin/structure/columns/${column.body.id}/archive`)
    .send({ archived: true })
    .expect(200);
  await call("get", "/api/admin/archive").expect(200);
});

test("la cuenta de servicio no accede a lo reservado", async () => {
  for (const [method, path] of [
    ["get", "/api/admin/users"],
    ["post", "/api/admin/users"],
    ["get", "/api/admin/ai"],
    ["get", "/api/admin/import"],
    ["post", "/api/admin/service-token"],
    ["delete", "/api/admin/service-token"],
    ["post", "/api/people"],
    ["post", "/api/clients"],
    ["put", "/api/admin/people/cualquiera"],
    ["put", "/api/admin/clients/cualquiera"],
    ["post", "/api/admin/structure/people/cualquiera/archive"],
    ["post", "/api/cards/cualquiera/recommend"],
  ])
    await call(method, path).send({}).expect(403);
});

test("documentación no hereda los permisos del servicio", () => {
  assert.equal(
    canManage({
      user: { role: "DOCUMENTATION" },
      method: "POST",
      baseUrl: "/api",
      path: "/boards",
    }),
    false,
  );
});
