const express = require("express");
const { error } = require("../../application/cards");
const { explain } = require("../shared/run");
const { projectProgress } = require("./progress");
const { assessRisk, inputSchema } = require("./rules");
const { explainRisk } = require("./agent");

module.exports = (prisma) => {
  const router = express.Router();
  router.post("/boards/:id/analyze", async (req, res, next) => {
    try {
      if (req.user.role !== "ADMIN")
        throw error(403, "Solo administración puede ejecutar el análisis");
      const input = inputSchema.parse(req.body || {});
      const board = await prisma.$transaction(
        (tx) =>
          tx.board.findFirst({
            where: { id: req.params.id, archivedAt: null },
            include: {
              columns: true,
              cards: {
                where: { archivedAt: null },
                include: {
                  assignments: { include: { person: true } },
                  events: {
                    orderBy: [{ createdAt: "asc" }, { sequence: "asc" }],
                  },
                },
              },
            },
          }),
        { isolationLevel: "RepeatableRead" },
      );
      if (!board) throw error(404, "Tablero no disponible");
      if (board.type !== "SECONDARY")
        throw error(400, "El análisis corresponde a tableros secundarios");
      const report = projectProgress(board);
      const risk = assessRisk(report);
      res.json({
        ...report,
        risk,
        analysis: risk.summary,
        aiUsed: false,
        explanation: null,
        aiNote: null,
        trace: [],
        ...(input.explain && report.totalCards
          ? await explain(prisma, explainRisk(report, risk))
          : {}),
      });
    } catch (e) {
      next(e);
    }
  });
  return router;
};
