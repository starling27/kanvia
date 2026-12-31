const express = require("express");
const { error } = require("../../application/cards");
const { explain } = require("../shared/run");
const { loadWorld } = require("../shared/world");
const { diagnoseCard } = require("./pattern");

module.exports = (prisma) => {
  const router = express.Router();
  router.post("/cards/:id/diagnose", async (req, res, next) => {
    try {
      if (req.user.role !== "ADMIN")
        throw error(
          403,
          "Solo administración puede usar los patrones agénticos",
        );
      const world = await loadWorld(prisma);
      const card = world.cards.find((c) => c.id === req.params.id);
      if (!card) throw error(404, "Tarjeta no disponible");
      if (card.meaning === "terminada")
        throw error(400, "La tarjeta ya está terminada");
      res.json({
        diagnosis: null,
        path: [],
        ...(await explain(prisma, diagnoseCard(card.ref, world), 75000)),
      });
    } catch (e) {
      next(e);
    }
  });
  return router;
};
