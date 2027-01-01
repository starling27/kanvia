const express = require("express");
module.exports = (prisma) => {
  const router = express.Router();
  router.get("/snapshot", async (req, res, next) => {
    try {
      const [boards, people, clients, records, actors] =
        await prisma.$transaction(
          async (tx) =>
            Promise.all([
              tx.board.findMany({
                orderBy: require("./domain/board-order"),
                where: { archivedAt: null },
                include: {
                  columns: {
                    where: { archivedAt: null },
                    orderBy: { position: "asc" },
                  },
                  lanes: {
                    where: { archivedAt: null },
                    orderBy: { position: "asc" },
                  },
                  cards: {
                    include: {
                      assignments: true,
                      clients: true,
                      events: {
                        orderBy: [{ createdAt: "asc" }, { sequence: "asc" }],
                      },
                    },
                  },
                },
              }),
              tx.person.findMany({ include: { specialities: true } }),
              tx.client.findMany(),
              tx.importRecord.findMany(),
              tx.user.findMany({ select: { id: true, name: true } }),
            ]),
          { isolationLevel: "RepeatableRead" },
        );
      const names = Object.fromEntries(actors.map((u) => [u.id, u.name]));
      res.set("Cache-Control", "no-store").json({
        people: people.map((p) => ({
          ...p,
          weeklyHours: p.weeklyHours == null ? null : Number(p.weeklyHours),
        })),
        clients,
        boards: boards.map((b) => {
          const imported = records.find((r) => r.boardId === b.id)?.data;
          const convert = (c) => {
            const history = [];
            for (const e of c.events) {
              const actor = e.actorId
                ? names[e.actorId] || "Cuenta retirada"
                : "Autor anterior desconocido";
              if (e.data.column)
                history.push({
                  ...e.data,
                  at: e.createdAt.getTime(),
                  totalHours:
                    e.data.totalHours == null
                      ? null
                      : Number(e.data.totalHours),
                  people: e.data.people.map((p) => ({
                    ...p,
                    kind: p.kind || "REAL",
                    hours: p.hours == null ? null : Number(p.hours),
                  })),
                  actor,
                  type: e.type,
                });
              else if (history.length) {
                const previous = history.at(-1);
                history.push({
                  ...previous,
                  at: e.createdAt.getTime(),
                  actor,
                  type: e.type,
                  note:
                    e.type === "NOTE"
                      ? e.data.text
                      : e.type === "COMPLETION"
                        ? e.data.completed
                          ? "Cumplimiento confirmado"
                          : "Compromiso reabierto"
                        : undefined,
                });
              }
            }
            return {
              ...c,
              partial: !!history[0]?.partial,
              sample: !!history[0]?.sample,
              desc: c.description,
              lane: c.laneId,
              totalHours: c.totalHours == null ? null : Number(c.totalHours),
              clients: c.clients.map((x) => x.clientId),
              links: c.assignments.map((a) => ({
                ...a,
                assignmentId: a.id,
                id: a.personId,
                kind: people.find((p) => p.id === a.personId)?.kind || "REAL",
                hours: a.hours == null ? null : Number(a.hours),
                date: a.dueDate?.toISOString().slice(0, 10) || "",
              })),
              history,
              notes: c.events
                .filter((e) => e.type === "NOTE")
                .map((e) => ({
                  ...e,
                  actor: names[e.actorId] || "Cuenta retirada",
                })),
            };
          };
          const all = b.cards.map(convert);
          return {
            ...b,
            trackingSince:
              imported?.trackingSince ||
              Math.min(Date.now(), ...all.map((c) => c.createdAt.getTime())),
            removed: [
              ...(imported?.removed || []),
              ...all
                .filter((c) => c.archivedAt)
                .map((c) => ({
                  history: c.history,
                  until: new Date(c.archivedAt).getTime(),
                })),
            ],
            allCards: all,
            columns: b.columns.map((c) => ({
              ...c,
              cards: all.filter((t) => t.columnId === c.id && !t.archivedAt),
            })),
          };
        }),
      });
    } catch (e) {
      next(e);
    }
  });
  return router;
};
