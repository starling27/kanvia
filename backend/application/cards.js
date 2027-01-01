const { z } = require("zod");
const { cardInput, versionInput, error } = require("../domain/card");
const { lockPolicy, checkAssignments } = require("./assignment-policy");
async function lockColumns(tx, ids) {
  for (const id of [...new Set(ids)].sort()) {
    await tx.$queryRaw`SELECT id FROM "Column" WHERE id = ${id} FOR UPDATE`;
  }
}
async function reconcile(tx, ids) {
  for (const id of [...new Set(ids)]) {
    const column = await tx.column.findUniqueOrThrow({ where: { id } });
    const count = await tx.card.count({
      where: { columnId: id, archivedAt: null },
    });
    const active = await tx.alert.findFirst({
      where: { columnId: id, resolvedAt: null },
    });
    if (column.wipLimit != null && count > column.wipLimit) {
      if (active)
        await tx.alert.update({
          where: { id: active.id },
          data: { count, limit: column.wipLimit },
        });
      else
        await tx.alert.create({
          data: { columnId: id, count, limit: column.wipLimit },
        });
    } else if (active) {
      await tx.alert.update({
        where: { id: active.id },
        data: { count, resolvedAt: new Date() },
      });
    }
  }
}
async function event(tx, card, actorId, type) {
  const assignments = await tx.assignment.findMany({
    where: { cardId: card.id },
    include: { person: true },
  });
  const column = await tx.column.findUniqueOrThrow({
    where: { id: card.columnId },
  });
  const lane = await tx.lane.findUniqueOrThrow({ where: { id: card.laneId } });
  await tx.cardEvent.create({
    data: {
      cardId: card.id,
      actorId,
      type,
      data: JSON.parse(
        JSON.stringify({
          name: card.name,
          jira: card.jira,
          column: { id: column.id, name: column.name, color: column.color },
          lane: { id: lane.id, name: lane.name },
          totalHours: card.totalHours,
          people: assignments.map((a) => ({
            id: a.personId,
            name: a.person.name,
            kind: a.person.kind,
            hours: a.hours,
            date: a.dueDate?.toISOString().slice(0, 10) || "",
          })),
          archived: !!card.archivedAt,
        }),
      ),
    },
  });
}
function writer(user) {
  if (!["ADMIN", "SERVICE"].includes(user.role))
    throw error(403, "Solo administración puede editar asignaciones");
}
async function saveCard(prisma, user, boardId, id, raw) {
  writer(user);
  const { version, ...body } = raw;
  const input = cardInput.parse(body);
  if (id) versionInput.parse(version);
  const sum = input.assignments.reduce(
    (n, a) => n + Math.round((a.hours || 0) * 100),
    0,
  );
  if (
    (sum && !input.totalHours) ||
    sum > Math.round((input.totalHours || 0) * 100)
  )
    throw error(400, "Las horas asignadas superan la complejidad");
  if (
    new Set(input.assignments.map((a) => a.personId)).size !==
    input.assignments.length
  )
    throw error(400, "Responsables duplicados");
  for (const a of input.assignments)
    if (
      a.dueDate &&
      new Date(a.dueDate).toISOString().slice(0, 10) !== a.dueDate
    )
      throw error(400, "Fecha inválida");
  return prisma.$transaction(async (tx) => {
    await lockPolicy(tx);
    const old = id
      ? await tx.card.findUnique({
          where: { id },
          include: { assignments: true },
        })
      : null;
    if (id && (!old || old.boardId !== boardId || old.archivedAt))
      throw error(404, "Tarjeta no disponible");
    const board = await tx.board.findFirst({
      where: { id: boardId, archivedAt: null },
    });
    if (!board) throw error(404, "Tablero no disponible");
    await lockColumns(tx, [input.columnId, ...(old ? [old.columnId] : [])]);
    const column = await tx.column.findFirst({
      where: { id: input.columnId, boardId, archivedAt: null },
    });
    const lane = await tx.lane.findFirst({
      where: { id: input.laneId, boardId, archivedAt: null },
    });
    if (!column || !lane) throw error(400, "Destino inválido");
    await checkAssignments(tx, column, input.assignments);
    const changed = old && old.columnId !== input.columnId;
    const values = {
      name: input.name,
      jira: input.jira === undefined ? old?.jira || null : input.jira || null,
      description: input.description,
      totalHours: input.totalHours ?? null,
      columnId: column.id,
      laneId: lane.id,
    };
    let card;
    if (old) {
      const result = await tx.card.updateMany({
        where: { id, version, archivedAt: null },
        data: { ...values, version: { increment: 1 } },
      });
      if (!result.count)
        throw error(
          409,
          "La tarjeta fue actualizada. Revise el estado actual.",
        );
      card = await tx.card.findUniqueOrThrow({ where: { id } });
      await tx.assignment.deleteMany({ where: { cardId: id } });
      await tx.cardClient.deleteMany({ where: { cardId: id } });
    } else card = await tx.card.create({ data: { ...values, boardId } });
    for (const a of input.assignments) {
      // El cumplimiento se conserva si no cambian la etapa, la persona ni la fecha.
      const kept = changed
        ? null
        : old?.assignments.find(
            (p) =>
              p.personId === a.personId &&
              (p.dueDate?.toISOString().slice(0, 10) || null) ===
                (a.dueDate || null),
          );
      const person = await tx.person.findFirst({
        where: { id: a.personId, archivedAt: null },
      });
      if (!person) throw error(400, "Responsable no disponible");
      await tx.assignment.create({
        data: {
          cardId: card.id,
          personId: a.personId,
          hours: a.hours ?? null,
          dueDate: !changed && a.dueDate ? new Date(a.dueDate) : null,
          completedAt: kept?.completedAt || null,
          completedBy: kept?.completedAt ? kept.completedBy : null,
        },
      });
    }
    for (const clientId of new Set(input.clientIds))
      await tx.cardClient.create({ data: { cardId: card.id, clientId } });
    await event(tx, card, user.id, old ? "UPDATED" : "CREATED");
    await reconcile(tx, [column.id, ...(old ? [old.columnId] : [])]);
    return card;
  });
}
async function moveCard(prisma, user, id, raw) {
  const input = z
    .object({
      columnId: z.string(),
      version: versionInput,
      clearAssignees: z.boolean().default(false),
      laneId: z.string().optional(),
    })
    .strict()
    .parse(raw);
  return prisma.$transaction(async (tx) => {
    await lockPolicy(tx);
    const card = await tx.card.findUnique({
      where: { id },
      include: { assignments: true },
    });
    if (!card || card.archivedAt) throw error(404, "Tarjeta no disponible");
    if (
      user.role === "DOCUMENTATION" &&
      !card.assignments.some((a) => a.personId === user.personId)
    )
      throw error(403, "Tarjeta no asignada");
    await lockColumns(tx, [card.columnId, input.columnId]);
    const target = await tx.column.findFirst({
      where: {
        id: input.columnId,
        boardId: card.boardId,
        archivedAt: null,
        board: { archivedAt: null },
      },
    });
    if (!target) throw error(400, "Destino inválido");
    await checkAssignments(
      tx,
      target,
      input.clearAssignees && card.columnId !== target.id
        ? []
        : card.assignments,
      { allowArchivedReal: true },
    );
    if (input.laneId && input.laneId !== card.laneId) {
      writer(user);
      if (
        !(await tx.lane.findFirst({
          where: { id: input.laneId, boardId: card.boardId, archivedAt: null },
        }))
      )
        throw error(400, "Carril inválido");
    }
    const result = await tx.card.updateMany({
      where: { id, version: input.version, archivedAt: null },
      data: {
        columnId: target.id,
        laneId: input.laneId || card.laneId,
        version: { increment: 1 },
      },
    });
    if (!result.count) throw error(409, "La tarjeta fue actualizada");
    if (card.columnId !== target.id) {
      if (input.clearAssignees)
        await tx.assignment.deleteMany({ where: { cardId: id } });
      else
        await tx.assignment.updateMany({
          where: { cardId: id },
          data: { dueDate: null, completedAt: null, completedBy: null },
        });
    }
    const current = await tx.card.findUniqueOrThrow({ where: { id } });
    await event(tx, current, user.id, "MOVED");
    await reconcile(tx, [card.columnId, target.id]);
    return current;
  });
}
module.exports = {
  saveCard,
  moveCard,
  event,
  reconcile,
  lockColumns,
  error,
  writer,
};
