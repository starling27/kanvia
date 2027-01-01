const express = require("express");
const { z } = require("zod");
const { boardType, stageType, jira } = require("./domain/board");
const {
  saveCard,
  moveCard,
  event,
  reconcile,
  lockColumns,
  error,
} = require("./application/cards");
const { adminOrService: admin } = require("./permissions");
const {
  lockPolicy,
  checkAssignments,
  isVirtual,
} = require("./application/assignment-policy");
module.exports = (prisma) => {
  const router = express.Router();
  const run = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res)).catch(next);
  router.post(
    "/boards",
    admin,
    run(async (req, res) => {
      const body = z
        .object({
          name: z.string().trim().min(1).max(90),
          type: boardType.default("PRIMARY"),
          jira: jira.optional(),
          columns: z
            .array(
              z.union([
                z.string().trim().min(1).max(90),
                z
                  .object({
                    name: z.string().trim().min(1).max(90),
                    stageType: stageType.default("OTHER"),
                    allowVirtualAssignees: z.boolean().default(false),
                  })
                  .strict(),
              ]),
            )
            .min(1),
          lanes: z.array(z.string().trim().min(1).max(55)).min(1),
        })
        .strict()
        .parse(req.body);
      res.status(201).json(
        await prisma.board.create({
          data: {
            name: body.name,
            type: body.type,
            jira: body.jira || null,
            columns: {
              create: body.columns.map((column, position) => {
                if (
                  typeof column !== "string" &&
                  column.stageType === "IN_PROGRESS" &&
                  column.allowVirtualAssignees
                )
                  throw error(
                    400,
                    "Desarrollo no admite responsables virtuales",
                  );
                return {
                  name: typeof column === "string" ? column : column.name,
                  stageType:
                    typeof column === "string" ? "OTHER" : column.stageType,
                  allowVirtualAssignees:
                    typeof column === "string"
                      ? false
                      : column.allowVirtualAssignees,
                  position,
                  color: position % 8,
                };
              }),
            },
            lanes: {
              create: body.lanes.map((name, position) => ({
                name,
                position,
                color: position % 8,
              })),
            },
          },
          include: { columns: true, lanes: true },
        }),
      );
    }),
  );
  router.post(
    "/boards/:boardId/cards",
    run(async (req, res) =>
      res
        .status(201)
        .json(
          await saveCard(prisma, req.user, req.params.boardId, null, req.body),
        ),
    ),
  );
  router.put(
    "/boards/:boardId/cards/:id",
    run(async (req, res) =>
      res.json(
        await saveCard(
          prisma,
          req.user,
          req.params.boardId,
          req.params.id,
          req.body,
        ),
      ),
    ),
  );
  router.post(
    "/cards/:id/move",
    run(async (req, res) =>
      res.json(await moveCard(prisma, req.user, req.params.id, req.body)),
    ),
  );
  router.get(
    "/cards/:id/history",
    run(async (req, res) =>
      res.json(
        await prisma.cardEvent.findMany({
          where: { cardId: req.params.id },
          orderBy: [{ createdAt: "asc" }, { sequence: "asc" }],
        }),
      ),
    ),
  );
  router.post(
    "/cards/:id/notes",
    run(async (req, res) => {
      const text = z.string().trim().min(1).max(10000).parse(req.body.text);
      const note = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Card" WHERE id = ${req.params.id} FOR UPDATE`;
        const card = await tx.card.findUnique({
          where: { id: req.params.id },
          include: { assignments: true, board: true },
        });
        if (!card || card.archivedAt || card.board.archivedAt)
          throw error(404, "Tarjeta no disponible");
        if (
          req.user.role === "DOCUMENTATION" &&
          !card.assignments.some((a) => a.personId === req.user.personId)
        )
          throw error(403, "Tarjeta no asignada");
        return tx.cardEvent.create({
          data: {
            cardId: card.id,
            actorId: req.user.id,
            type: "NOTE",
            data: {
              text,
              columnId: card.columnId,
              laneId: card.laneId,
              assignments: JSON.parse(JSON.stringify(card.assignments)),
            },
          },
        });
      });
      res.status(201).json(note);
    }),
  );
  router.post(
    "/cards/:id/archive",
    admin,
    run(async (req, res) => {
      const version = z.number().int().nonnegative().parse(req.body.version);
      const archived = z.boolean().parse(req.body.archived);
      const clearVirtualAssignees = z
        .boolean()
        .default(false)
        .parse(req.body.clearVirtualAssignees);
      const current = await prisma.$transaction(async (tx) => {
        await lockPolicy(tx);
        const card = await tx.card.findUniqueOrThrow({
          where: { id: req.params.id },
          include: { assignments: { include: { person: true } } },
        });
        const columnId =
          !archived && typeof req.body.columnId === "string"
            ? req.body.columnId
            : card.columnId;
        const laneId =
          !archived && typeof req.body.laneId === "string"
            ? req.body.laneId
            : card.laneId;
        await lockColumns(tx, [card.columnId, columnId]);
        const column = await tx.column.findUniqueOrThrow({
          where: { id: columnId },
          include: { board: true },
        });
        const lane = await tx.lane.findUniqueOrThrow({
          where: { id: laneId },
        });
        if (column.boardId !== card.boardId || lane.boardId !== card.boardId)
          throw error(400, "Destino inválido");
        if (
          !archived &&
          (column.archivedAt || lane.archivedAt || column.board.archivedAt)
        )
          throw error(409, "El destino original está archivado");
        if (!archived) {
          const virtuals = card.assignments.filter((a) => isVirtual(a.person));
          const remaining = clearVirtualAssignees
            ? card.assignments.filter((a) => !isVirtual(a.person))
            : card.assignments;
          try {
            await checkAssignments(tx, column, remaining, {
              allowArchivedReal: true,
            });
          } catch (cause) {
            if (virtuals.length && !clearVirtualAssignees)
              throw Object.assign(
                error(
                  409,
                  "Para restaurar esta tarjeta debe retirar sus responsables virtuales incompatibles",
                ),
                { publicCode: "VIRTUAL_RESTORE_REQUIRES_CLEAR" },
              );
            throw cause;
          }
          if (clearVirtualAssignees && virtuals.length)
            await tx.assignment.deleteMany({
              where: { id: { in: virtuals.map((a) => a.id) } },
            });
        }
        const result = await tx.card.updateMany({
          where: { id: card.id, version },
          data: {
            archivedAt: archived ? new Date() : null,
            columnId: column.id,
            laneId: lane.id,
            version: { increment: 1 },
          },
        });
        if (!result.count) throw error(409, "La tarjeta fue actualizada");
        if (!archived && column.id !== card.columnId)
          await tx.assignment.updateMany({
            where: { cardId: card.id },
            data: { dueDate: null, completedAt: null, completedBy: null },
          });
        const updated = await tx.card.findUniqueOrThrow({
          where: { id: card.id },
        });
        await event(
          tx,
          updated,
          req.user.id,
          archived ? "ARCHIVED" : "RESTORED",
        );

        await reconcile(tx, [card.columnId, column.id]);
        return updated;
      });
      res.json(current);
    }),
  );
  router.put(
    "/columns/:id/wip",
    admin,
    run(async (req, res) => {
      const wipLimit = z
        .number()
        .int()
        .positive()
        .nullable()
        .parse(req.body.wipLimit);
      res.json(
        await prisma.$transaction(async (tx) => {
          await lockColumns(tx, [req.params.id]);
          const column = await tx.column.update({
            where: { id: req.params.id },
            data: { wipLimit },
          });
          await reconcile(tx, [column.id]);
          return column;
        }),
      );
    }),
  );
  router.get(
    "/alerts",
    admin,
    run(async (req, res) =>
      res.json(
        await prisma.alert.findMany({
          include: { column: true },
          orderBy: { startedAt: "desc" },
          take: 200,
        }),
      ),
    ),
  );
  router.get(
    "/people",
    run(async (req, res) =>
      res.json(
        await prisma.person.findMany({
          where: { archivedAt: null },
          include: { specialities: true },
          orderBy: { name: "asc" },
        }),
      ),
    ),
  );
  router.post(
    "/people",
    admin,
    run(async (req, res) => {
      const data = z
        .object({
          name: z.string().trim().min(1).max(90),
          color: z.number().int().min(0).max(7).default(0),
          kind: z.enum(["REAL", "VIRTUAL"]).default("REAL"),
          weeklyHours: z.number().nonnegative().max(168).optional(),
        })
        .strict()
        .parse(req.body);
      if (data.kind === "VIRTUAL" && data.weeklyHours != null)
        throw error(
          400,
          "Los responsables virtuales no admiten capacidad semanal",
        );
      res.status(201).json(await prisma.person.create({ data }));
    }),
  );
  router.get(
    "/clients",
    run(async (req, res) =>
      res.json(await prisma.client.findMany({ orderBy: { name: "asc" } })),
    ),
  );
  router.post(
    "/clients",
    admin,
    run(async (req, res) => {
      const data = z
        .object({
          name: z.string().trim().min(1).max(90),
          color: z.number().int().min(0).max(7).default(0),
        })
        .strict()
        .parse(req.body);
      res.status(201).json(await prisma.client.create({ data }));
    }),
  );
  return router;
};
