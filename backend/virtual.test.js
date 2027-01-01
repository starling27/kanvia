const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const request = require("supertest");
require("dotenv").config();
require("./test-safety").assertIsolatedTestDatabase();
const { app, prisma } = require("./server");
const { digest } = require("./auth");
const { projectProgress } = require("./agentic/project-risk/progress");
const { buildWorld } = require("./agentic/shared/world");
const { createBoardTools } = require("./agentic/shared/board-tools");
const { rankCandidates } = require("./agentic/assignee-recommendation/rules");
after(() => prisma.$disconnect());

test("virtual responsables: API, history, permissions and concurrent policy changes", async (t) => {
  process.env.APP_ORIGIN = "http://localhost:3000";
  const token = randomUUID();
  const user = await prisma.user.create({
    data: {
      username: "virtual-" + randomUUID(),
      name: "Virtual test admin",
      role: "ADMIN",
      mustChangePassword: false,
    },
  });
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: digest(token),
      expiresAt: new Date(Date.now() + 600000),
    },
  });
  const call = (method, path, body) =>
    request(app)
      [method]("/api" + path)
      .set("Origin", process.env.APP_ORIGIN)
      .set("Cookie", "kanvia_session=" + token)
      .send(body);
  const person = async (name, kind = "REAL") =>
    (await call("post", "/people", { name, kind }).expect(201)).body;
  const real = await person("Developer");
  const qa = await person("QA", "VIRTUAL");
  const ops = await person("Operations", "VIRTUAL");
  const board = (
    await call("post", "/boards", {
      name: "Virtual board",
      type: "SECONDARY",
      columns: [
        { name: "Waiting", stageType: "BLOCKED", allowVirtualAssignees: true },
        { name: "Development", stageType: "IN_PROGRESS" },
        { name: "Done", stageType: "DONE", allowVirtualAssignees: true },
      ],
      lanes: ["Normal"],
    }).expect(201)
  ).body;
  const [waiting, dev, done] = board.columns.sort(
    (a, b) => a.position - b.position,
  );
  const input = {
    name: "External work",
    description: "",
    totalHours: 100,
    columnId: waiting.id,
    laneId: board.lanes[0].id,
    assignments: [
      { personId: qa.id, hours: null, dueDate: "2020-01-01" },
      { personId: ops.id, hours: null, dueDate: "2020-01-02" },
    ],
    clientIds: [],
  };
  let card = (
    await call("post", `/boards/${board.id}/cards`, input).expect(201)
  ).body;
  const updatePerson = (p, kind, weeklyHours = null) =>
    call("put", "/admin/people/" + p.id, {
      name: p.name,
      color: p.color,
      weeklyHours,
      kind,
      clientIds: [],
    });
  const policy = (body) =>
    call("patch", "/admin/structure/columns/" + waiting.id, body);

  await t.test(
    "virtuals have dates but no capacity, hours, accounts or mixed assignments",
    async () => {
      await call("post", "/people", {
        name: "Invalid",
        kind: "VIRTUAL",
        weeklyHours: 0,
      }).expect(400);
      await updatePerson(qa, "VIRTUAL", 0).expect(400);
      for (const assignments of [
        [{ personId: qa.id, hours: 0 }],
        [{ personId: qa.id }, { personId: real.id }],
      ])
        await call("put", `/boards/${board.id}/cards/${card.id}`, {
          ...input,
          assignments,
          version: card.version,
        }).expect(400);
      await call("post", `/boards/${board.id}/cards`, {
        ...input,
        columnId: dev.id,
      }).expect(409);
      await call("post", "/admin/users", {
        username: "no-virtual-" + randomUUID(),
        name: "Invalid",
        role: "DOCUMENTATION",
        password: "test-virtual-password",
        personId: qa.id,
      }).expect(400);
      await call("patch", "/admin/users/" + user.id, {
        personId: qa.id,
      }).expect(400);
      await updatePerson(qa, "REAL").expect(409);
      await call("post", "/admin/structure/people/" + qa.id + "/archive", {
        archived: true,
      }).expect(409);
      assert.equal(
        (await prisma.card.findUnique({ where: { id: card.id } })).version,
        card.version,
      );
    },
  );
  await t.test(
    "policy cannot change under active virtual cards; moves require explicit clearing",
    async () => {
      await policy({ allowVirtualAssignees: false }).expect(409);
      await policy({ stageType: "IN_PROGRESS" }).expect(409);
      await call("patch", "/admin/structure/columns/" + dev.id, {
        allowVirtualAssignees: true,
      }).expect(400);
      await call("post", `/cards/${card.id}/move`, {
        columnId: dev.id,
        version: card.version,
      }).expect(409);
      await call("post", `/cards/${card.id}/recommend`, {}).expect(409);
      const snapshot = (await call("get", "/snapshot").expect(200)).body;
      const c = snapshot.boards
        .find((b) => b.id === board.id)
        .allCards.find((c) => c.id === card.id);
      assert.equal(c.links.length, 2);
      assert.ok(c.links.every((a) => a.kind === "VIRTUAL" && a.hours === null));
      assert.ok(c.history[0].people.every((a) => a.kind === "VIRTUAL"));
    },
  );
  await t.test(
    "external overdue signals do not consume developer capacity or inflate progress",
    async () => {
      const source = await prisma.board.findUnique({
        where: { id: board.id },
        include: {
          columns: true,
          cards: {
            include: {
              assignments: { include: { person: true } },
              events: true,
              clients: { include: { client: true } },
            },
          },
        },
      });
      const report = projectProgress(source);
      assert.equal(report.totalHours, 100);
      assert.equal(report.progress, 0);
      assert.ok(
        report.cards[0].signals.includes(
          "Compromiso de equipo externo vencido",
        ),
      );
      const world = buildWorld([source], [qa, ops, real]);
      const { tools } = createBoardTools(world);
      const unassigned = await tools.buscar_tarjetas.execute({
        sinResponsable: true,
      });
      assert.equal(unassigned.total, 1);
      assert.equal(unassigned.tarjetas[0].responsables[0].tipo, "virtual");
      const load = await tools.consultar_carga.execute({});
      assert.deepEqual(
        load.personas.map((p) => p.nombre),
        [real.name],
      );
      const ranking = rankCandidates(
        { totalHours: 100, clients: [] },
        [qa, real].map((p) => ({
          ...p,
          weeklyHours: 40,
          assignments: [],
          specialities: [],
        })),
      );
      assert.deepEqual(
        ranking.candidates.map((p) => p.id),
        [real.id],
      );
    },
  );
  await t.test(
    "stage changes preserve external history and reset commitments",
    async () => {
      card = (
        await call("post", `/cards/${card.id}/move`, {
          columnId: done.id,
          version: card.version,
        }).expect(200)
      ).body;
      assert.ok(
        (
          await prisma.assignment.findMany({ where: { cardId: card.id } })
        ).every((a) => a.dueDate === null),
      );
      card = (
        await call("post", `/cards/${card.id}/move`, {
          columnId: dev.id,
          clearAssignees: true,
          version: card.version,
        }).expect(200)
      ).body;
      assert.equal(
        await prisma.assignment.count({ where: { cardId: card.id } }),
        0,
      );
      const events = await prisma.cardEvent.findMany({
        where: { cardId: card.id },
        orderBy: { sequence: "asc" },
      });
      assert.equal(events[0].data.people[0].date, "2020-01-01");
      assert.equal(events[0].data.people[0].kind, "VIRTUAL");
      assert.equal(events.at(-1).actorId, user.id);
      assert.deepEqual(events.at(-1).data.people, []);
    },
  );
  await t.test(
    "restore requires explicit clearing if a virtual or its column was archived/changed",
    async () => {
      let archived = (
        await call("post", `/boards/${board.id}/cards`, input).expect(201)
      ).body;
      archived = (
        await call("post", `/cards/${archived.id}/archive`, {
          archived: true,
          version: archived.version,
        }).expect(200)
      ).body;
      await call("post", "/admin/structure/people/" + qa.id + "/archive", {
        archived: true,
      }).expect(200);
      await policy({ allowVirtualAssignees: false }).expect(200);
      const conflict = await call("post", `/cards/${archived.id}/archive`, {
        archived: false,
        version: archived.version,
      }).expect(409);
      assert.equal(conflict.body.code, "VIRTUAL_RESTORE_REQUIRES_CLEAR");
      assert.equal(
        await prisma.assignment.count({ where: { cardId: archived.id } }),
        2,
      );
      const restored = (
        await call("post", `/cards/${archived.id}/archive`, {
          archived: false,
          version: archived.version,
          columnId: dev.id,
          laneId: input.laneId,
          clearVirtualAssignees: true,
        }).expect(200)
      ).body;
      assert.equal(restored.columnId, dev.id);
      assert.equal(restored.totalHours, "100");
      assert.equal(
        await prisma.assignment.count({ where: { cardId: restored.id } }),
        0,
      );
      assert.ok(
        (
          await prisma.cardEvent.findFirst({
            where: { cardId: restored.id, type: "ARCHIVED" },
          })
        ).data.people.every((a) => a.kind === "VIRTUAL"),
      );
    },
  );
  await t.test(
    "simultaneous assignment and column policy changes leave a valid result",
    async () => {
      for (let n = 0; n < 3; n++) {
        await policy({ allowVirtualAssignees: true }).expect(200);
        const [assigned, disabled] = await Promise.all([
          call("post", `/boards/${board.id}/cards`, {
            ...input,
            assignments: [{ personId: ops.id }],
          }),
          policy({ allowVirtualAssignees: false }),
        ]);
        assert.ok(
          (assigned.status === 201 && disabled.status === 409) ||
            (assigned.status === 409 && disabled.status === 200),
        );
        if (assigned.status === 201)
          await call("post", `/cards/${assigned.body.id}/archive`, {
            archived: true,
            version: assigned.body.version,
          }).expect(200);
      }
    },
  );
  await t.test(
    "conversion and account linking serialize without granting virtual access",
    async () => {
      const linked = await person("Conversion race");
      const target = await prisma.user.create({
        data: {
          username: "race-" + randomUUID(),
          name: "Race",
          role: "DOCUMENTATION",
        },
      });
      const [conversion, link] = await Promise.all([
        updatePerson(linked, "VIRTUAL"),
        call("patch", "/admin/users/" + target.id, { personId: linked.id }),
      ]);
      assert.ok(
        (conversion.status === 200 && link.status === 400) ||
          (conversion.status === 409 && link.status === 200),
      );
      const p = await prisma.person.findUnique({ where: { id: linked.id } });
      const u = await prisma.user.findUnique({ where: { id: target.id } });
      assert.ok(p.kind !== "VIRTUAL" || u.personId === null);
    },
  );
});
