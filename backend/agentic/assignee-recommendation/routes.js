const express = require("express");
const { error } = require("../../application/cards");
const { explain } = require("../shared/run");
const { rankCandidates, inputSchema } = require("./rules");
const { explainRanking } = require("./agent");

module.exports = (prisma) => {
  const router = express.Router();
  router.post("/cards/:id/recommend", async (req, res, next) => {
    try {
      if (req.user.role !== "ADMIN")
        throw error(403, "Solo administración puede recomendar y asignar");
      const input = inputSchema.parse(req.body || {});
      const card = await prisma.card.findUnique({
        where: { id: req.params.id },
        include: { assignments: true, clients: true },
      });
      if (!card || card.archivedAt) throw error(404, "Tarjeta no disponible");
      if (card.assignments.length)
        throw error(409, "La tarjeta ya tiene responsables");
      if (!card.totalHours) throw error(400, "Defina la complejidad en horas");
      const people = await prisma.person.findMany({
        where: { archivedAt: null, kind: "REAL" },
        include: {
          specialities: true,
          assignments: {
            where: {
              completedAt: null,
              card: { archivedAt: null, board: { archivedAt: null } },
            },
            include: { card: { include: { column: true } } },
          },
        },
      });
      const result = rankCandidates(card, people);
      res.json({
        ...result,
        aiUsed: false,
        explanation: null,
        aiNote: null,
        trace: [],
        ...(input.explain
          ? await explain(
              prisma,
              explainRanking(card, result.candidates),
              30000,
            )
          : {}),
      });
    } catch (e) {
      next(e);
    }
  });
  return router;
};
