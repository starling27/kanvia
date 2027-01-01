const express = require("express");
const { error, reconcile } = require("./application/cards");
const { lockPolicy } = require("./application/assignment-policy");
let legacy;
module.exports = (prisma) => {
  const router = express.Router();
  router.use((req, res, next) =>
    req.user.role === "ADMIN"
      ? next()
      : res.status(403).json({ error: "Solo administración" }),
  );
  router.get("/import", async (req, res, next) => {
    try {
      res.json({
        available:
          !(
            (await prisma.board.count()) ||
            (await prisma.person.count()) ||
            (await prisma.client.count()) ||
            (await prisma.user.count({
              where: { id: { notIn: ["initial-admin", "initial-service"] } },
            }))
          ) &&
          !(await prisma.installation.findUnique({ where: { id: "main" } }))
            .importedAt,
      });
    } catch (e) {
      next(e);
    }
  });
  router.post("/import", async (req, res, next) => {
    try {
      legacy ??= require("../dist/model-server.cjs");
      let data;
      try {
        data = legacy.readBackup(JSON.stringify(req.body));
      } catch {
        throw error(400, "Copia de Kanvia no válida");
      }
      const result = await prisma.$transaction(
        async (tx) => {
          await lockPolicy(tx, true);
          await tx.$queryRaw`SELECT id FROM "Installation" WHERE id='main' FOR UPDATE`;
          await tx.$executeRawUnsafe(
            'LOCK TABLE "Board", "Person", "Client", "User" IN SHARE ROW EXCLUSIVE MODE',
          );
          if (
            (await tx.installation.findUniqueOrThrow({ where: { id: "main" } }))
              .importedAt ||
            (await tx.board.count()) ||
            (await tx.person.count()) ||
            (await tx.client.count()) ||
            (await tx.user.count({
              where: { id: { notIn: ["initial-admin", "initial-service"] } },
            }))
          )
            throw error(409, "La importación requiere una instalación limpia");
          for (const p of data.people)
            await tx.person.create({
              data: { id: p.id, name: p.name, color: p.color },
            });
          for (const c of data.clients)
            await tx.client.create({
              data: { id: c.id, name: c.name, color: c.color },
            });
          let count = 0;
          for (const b of data.boards) {
            await tx.board.create({ data: { id: b.id, name: b.name } });
            for (const [position, c] of b.columns.entries())
              await tx.column.create({
                data: {
                  id: c.id,
                  boardId: b.id,
                  name: c.name,
                  color: c.color,
                  position,
                },
              });
            for (const [position, l] of b.lanes.entries())
              await tx.lane.create({
                data: {
                  id: l.id,
                  boardId: b.id,
                  name: l.name,
                  color: l.color,
                  position,
                },
              });
            // Imported board history includes intervals of previously removed cards.
            await tx.importRecord.create({
              data: {
                boardId: b.id,
                data: { trackingSince: b.trackingSince, removed: b.removed },
              },
            });
            for (const col of b.columns)
              for (const [position, c] of col.cards.entries()) {
                await tx.card.create({
                  data: {
                    id: c.id,
                    boardId: b.id,
                    columnId: col.id,
                    laneId: c.lane,
                    name: c.name,
                    description: c.desc,
                    totalHours: c.totalHours ?? null,
                    position,
                    createdAt: new Date(c.history[0].at),
                  },
                });
                for (const a of c.links)
                  await tx.assignment.create({
                    data: {
                      cardId: c.id,
                      personId: a.id,
                      hours: a.hours ?? null,
                      dueDate: new Date(a.date),
                    },
                  });
                for (const clientId of c.clients)
                  await tx.cardClient.create({
                    data: { cardId: c.id, clientId },
                  });
                for (const [index, e] of c.history.entries())
                  await tx.cardEvent.create({
                    data: {
                      id: c.id + "-import-" + String(index).padStart(8, "0"),
                      cardId: c.id,
                      type: "IMPORTED",
                      createdAt: new Date(e.at),
                      data: { ...e, partial: !!c.partial, sample: !!c.sample },
                    },
                  });
                count++;
              }
            await reconcile(
              tx,
              b.columns.map((c) => c.id),
            );
          }
          await tx.installation.update({
            where: { id: "main" },
            data: { importedAt: new Date() },
          });
          return {
            boards: data.boards.length,
            cards: count,
            people: data.people.length,
            clients: data.clients.length,
          };
        },
        { timeout: 120000, maxWait: 15000 },
      );
      res.status(201).json(result);
    } catch (e) {
      next(e);
    }
  });
  return router;
};
