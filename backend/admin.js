const express = require("express");
const { providers } = require("./agentic/shared/model");
const argon2 = require("argon2");
const { z } = require("zod");
const { boardType, stageType, jira } = require("./domain/board");
const { error, lockColumns, reconcile } = require("./application/cards");
const { adminOrService } = require("./permissions");
const {
  lockPolicy,
  checkUserPerson,
  isVirtual,
  allowsVirtual,
} = require("./application/assignment-policy");
const safeUser = {
  id: true,
  name: true,
  username: true,
  role: true,
  active: true,
  mustChangePassword: true,
  personId: true,
};
const label = z.string().trim().min(1).max(90);
module.exports = (prisma) => {
  const router = express.Router();
  const run = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res)).catch(next);
  router.use(adminOrService);
  router.get(
    "/users",
    run(async (req, res) =>
      res.json(await prisma.user.findMany({ select: safeUser })),
    ),
  );
  router.post(
    "/users",
    run(async (req, res) => {
      const body = z
        .object({
          username: z.string().regex(/^[a-z0-9._-]{3,80}$/),
          name: label,
          role: z.enum(["ADMIN", "DOCUMENTATION"]),
          personId: z.string().nullable(),
          password: z.string().min(12).max(256),
        })
        .strict()
        .parse(req.body);
      const { password, ...values } = body;
      const passwordHash = await argon2.hash(password, {
        type: argon2.argon2id,
      });
      res.status(201).json(
        await prisma.$transaction(async (tx) => {
          await lockPolicy(tx, true);
          await checkUserPerson(tx, values.personId);
          return tx.user.create({
            data: {
              ...values,
              passwordHash,
              mustChangePassword: true,
            },
            select: safeUser,
          });
        }),
      );
    }),
  );
  router.patch(
    "/users/:id",
    run(async (req, res) => {
      const values = z
        .object({
          active: z.boolean().optional(),
          role: z.enum(["ADMIN", "DOCUMENTATION"]).optional(),
          personId: z.string().nullable().optional(),
        })
        .strict()
        .parse(req.body);
      if (
        req.params.id === req.user.id &&
        (values.active === false || values.role === "DOCUMENTATION")
      )
        throw error(400, "No puede retirar su propio acceso administrativo");
      if (req.params.id === "initial-service")
        throw error(400, "La cuenta de servicio conserva su rol");
      res.json(
        await prisma.$transaction(async (tx) => {
          await lockPolicy(tx, true);
          if (values.personId !== undefined)
            await checkUserPerson(tx, values.personId);
          await tx.session.deleteMany({ where: { userId: req.params.id } });
          await tx.apiToken.updateMany({
            where: { userId: req.params.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          return tx.user.update({
            where: { id: req.params.id },
            data: values,
            select: safeUser,
          });
        }),
      );
    }),
  );
  router.put(
    "/people/:id",
    run(async (req, res) => {
      const body = z
        .object({
          name: label,
          color: z.number().int().min(0).max(7),
          weeklyHours: z.number().nonnegative().max(168).nullable(),
          kind: z.enum(["REAL", "VIRTUAL"]).optional(),
          clientIds: z.array(z.string()),
        })
        .strict()
        .parse(req.body);
      const { clientIds, ...values } = body;
      res.json(
        await prisma.$transaction(async (tx) => {
          await lockPolicy(tx, true);
          const old = await tx.person.findUniqueOrThrow({
            where: { id: req.params.id },
          });
          const kind = values.kind ?? old.kind;
          if (kind === "VIRTUAL" && values.weeklyHours != null)
            throw error(
              400,
              "Los responsables virtuales no admiten capacidad semanal",
            );
          if (kind !== old.kind) {
            const active = await tx.assignment.count({
              where: { personId: old.id, card: { archivedAt: null } },
            });
            if (active)
              throw error(
                409,
                "Retire las asignaciones de tarjetas activas antes de cambiar el tipo de responsable",
              );
            if (
              kind === "VIRTUAL" &&
              (await tx.user.count({ where: { personId: old.id } }))
            )
              throw error(
                409,
                "Desvincule la cuenta de acceso antes de convertir el responsable en virtual",
              );
          }
          const person = await tx.person.update({
            where: { id: req.params.id },
            data: values,
          });
          await tx.speciality.deleteMany({ where: { personId: person.id } });
          for (const clientId of new Set(clientIds))
            await tx.speciality.create({
              data: { personId: person.id, clientId },
            });
          return person;
        }),
      );
    }),
  );
  router.put(
    "/clients/:id",
    run(async (req, res) =>
      res.json(
        await prisma.client.update({
          where: { id: req.params.id },
          data: z
            .object({ name: label, color: z.number().int().min(0).max(7) })
            .strict()
            .parse(req.body),
        }),
      ),
    ),
  );
  router.post(
    "/boards/:id/columns",
    run(async (req, res) => {
      const body = z
        .object({
          name: label,
          stageType: stageType.default("OTHER"),
          allowVirtualAssignees: z.boolean().default(false),
          color: z.number().int().min(0).max(7).default(0),
        })
        .strict()
        .parse(req.body);
      if (body.stageType === "IN_PROGRESS" && body.allowVirtualAssignees)
        throw error(400, "Desarrollo no admite responsables virtuales");
      const position = await prisma.column.count({
        where: { boardId: req.params.id },
      });
      res.status(201).json(
        await prisma.column.create({
          data: { ...body, boardId: req.params.id, position },
        }),
      );
    }),
  );
  router.post(
    "/boards/:id/lanes",
    run(async (req, res) => {
      const body = z
        .object({
          name: label,
          color: z.number().int().min(0).max(7).default(0),
        })
        .strict()
        .parse(req.body);
      const position = await prisma.lane.count({
        where: { boardId: req.params.id },
      });
      res.status(201).json(
        await prisma.lane.create({
          data: { ...body, boardId: req.params.id, position },
        }),
      );
    }),
  );
  router.patch(
    "/structure/:type/:id",
    run(async (req, res) => {
      const types = { boards: "board", columns: "column", lanes: "lane" };
      const model = types[req.params.type];
      if (!model) throw error(404, "Tipo inválido");
      const values = z
        .object({
          name: label.optional(),
          position: z.number().int().nonnegative().optional(),
          type: boardType.optional(),
          jira: jira.optional(),
          stageType: stageType.optional(),
          allowVirtualAssignees: z.boolean().optional(),
        })
        .strict()
        .parse(req.body);
      if (model === "board" && values.position !== undefined)
        throw error(400, "Orden inválido");
      if (
        (model !== "board" &&
          (values.type !== undefined || values.jira !== undefined)) ||
        (model !== "column" &&
          (values.stageType !== undefined ||
            values.allowVirtualAssignees !== undefined))
      )
        throw error(400, "Campos no válidos para este elemento");
      res.json(
        await prisma.$transaction(async (tx) => {
          await lockPolicy(tx, true);
          if (model === "column") {
            await lockColumns(tx, [req.params.id]);
            const old = await tx.column.findUniqueOrThrow({
              where: { id: req.params.id },
            });
            if ((values.stageType ?? old.stageType) === "IN_PROGRESS") {
              if (values.allowVirtualAssignees === true)
                throw error(400, "Desarrollo no admite responsables virtuales");
              values.allowVirtualAssignees = false;
            }
            if (!allowsVirtual({ ...old, ...values })) {
              const active = await tx.card.count({
                where: {
                  columnId: old.id,
                  archivedAt: null,
                  assignments: { some: { person: { kind: "VIRTUAL" } } },
                },
              });
              if (active)
                throw error(
                  409,
                  "Retire o reasigne los responsables virtuales de las tarjetas activas antes de cambiar esta columna",
                );
            }
          }
          return tx[model].update({
            where: { id: req.params.id },
            data: values,
          });
        }),
      );
    }),
  );
  router.post(
    "/structure/:type/:id/archive",
    run(async (req, res) => {
      const model = {
        boards: "board",
        columns: "column",
        lanes: "lane",
        people: "person",
      }[req.params.type];
      if (!model) throw error(404, "Tipo inválido");
      const archived = z.boolean().parse(req.body.archived);
      res.json(
        await prisma.$transaction(async (tx) => {
          await lockPolicy(tx, true);
          // Serialize structural archiving with all card writes.
          await tx.$executeRawUnsafe(
            'LOCK TABLE "Column" IN SHARE ROW EXCLUSIVE MODE',
          );
          const row = await tx[model].findUniqueOrThrow({
            where: { id: req.params.id },
          });
          if (archived && model === "person" && isVirtual(row)) {
            const count = await tx.assignment.count({
              where: { personId: row.id, card: { archivedAt: null } },
            });
            if (count)
              throw error(
                409,
                `Reasigne o retire este responsable virtual de ${count} tarjeta(s) activa(s) antes de archivarlo`,
              );
          }
          if (model !== "person") {
            const columns = await tx.column.findMany({
              where:
                model === "column"
                  ? { id: row.id }
                  : { boardId: model === "board" ? row.id : row.boardId },
              select: { id: true },
            });
            await lockColumns(
              tx,
              columns.map((column) => column.id),
            );
          }
          if (archived && model !== "person") {
            const count = await tx.card.count({
              where: {
                archivedAt: null,
                [{ board: "boardId", column: "columnId", lane: "laneId" }[
                  model
                ]]: row.id,
              },
            });
            if (count)
              throw error(
                409,
                "Archive o traslade las tarjetas activas primero",
              );
          }
          if (
            archived &&
            ["column", "lane"].includes(model) &&
            (await tx[model].count({
              where: { boardId: row.boardId, archivedAt: null },
            })) <= 1
          )
            throw error(409, "Debe conservar una etapa y un carril activos");
          return tx[model].update({
            where: { id: row.id },
            data: { archivedAt: archived ? new Date() : null },
          });
        }),
      );
    }),
  );
  router.get(
    "/archive",
    run(async (req, res) =>
      res.json({
        cards: await prisma.card.findMany({
          where: { archivedAt: { not: null } },
          include: { board: true },
        }),
        boards: await prisma.board.findMany({
          where: { archivedAt: { not: null } },
        }),
        columns: await prisma.column.findMany({
          where: { archivedAt: { not: null } },
        }),
        lanes: await prisma.lane.findMany({
          where: { archivedAt: { not: null } },
        }),
        people: await prisma.person.findMany({
          where: { archivedAt: { not: null } },
        }),
      }),
    ),
  );
  router.post(
    "/assignments/:id/complete",
    run(async (req, res) => {
      const completed = z.boolean().parse(req.body.completed);
      const result = await prisma.$transaction(async (tx) => {
        const a = await tx.assignment.findUniqueOrThrow({
          where: { id: req.params.id },
        });
        await tx.$queryRaw`SELECT id FROM "Card" WHERE id=${a.cardId} FOR UPDATE`;
        const current = await tx.assignment.update({
          where: { id: a.id },
          data: {
            completedAt: completed ? new Date() : null,
            completedBy: completed ? req.user.id : null,
          },
        });
        await tx.card.update({
          where: { id: a.cardId },
          data: { version: { increment: 1 } },
        });
        await tx.cardEvent.create({
          data: {
            cardId: a.cardId,
            actorId: req.user.id,
            type: "COMPLETION",
            data: { personId: a.personId, completed },
          },
        });
        return current;
      });
      res.json(result);
    }),
  );
  router.get(
    "/ai",
    run(async (req, res) =>
      res.json(await prisma.aiBudget.findUnique({ where: { id: "main" } })),
    ),
  );
  router.put(
    "/ai",
    run(async (req, res) => {
      const data = z
        .object({
          enabled: z.boolean(),
          provider: z.enum(Object.keys(providers)),
          model: label,
          remainingCalls: z.number().int().min(0).max(1000),
          maxOutputTokens: z.number().int().min(64).max(2000),
        })
        .strict()
        .parse(req.body);
      res.json(await prisma.aiBudget.update({ where: { id: "main" }, data }));
    }),
  );
  return router;
};
