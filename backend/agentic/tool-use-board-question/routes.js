const express = require("express");
const { z } = require("zod");
const { error } = require("../../application/cards");
const { explain } = require("../shared/run");
const { loadWorld } = require("../shared/world");
const { askBoard } = require("./pattern");

const inputSchema = z
  .object({ question: z.string().trim().min(3).max(500) })
  .strict();

module.exports = (prisma) => {
  const router = express.Router();
  router.post("/agentic/ask", async (req, res, next) => {
    try {
      if (req.user.role !== "ADMIN")
        throw error(
          403,
          "Solo administración puede usar los patrones agénticos",
        );
      const { question } = inputSchema.parse(req.body || {});
      const world = await loadWorld(prisma);
      res.json({
        evidence: [],
        ...(await explain(prisma, askBoard(question, world), 60000)),
      });
    } catch (e) {
      next(e);
    }
  });
  return router;
};
