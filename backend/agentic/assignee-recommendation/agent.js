// Opcional: una sola llamada que redacta la comparación. El orden ya lo decidieron las reglas.
const SYSTEM =
  "Ayuda al administrador de un Kanban a comparar candidatos. Usa exclusivamente los datos entregados y respeta su orden. Explica carga, capacidad y afinidad, cita datos faltantes y no inventes fechas ni disponibilidad. Nadie se descarta por falta de afinidad. La asignación la confirma el administrador. Responde en español.";

const explainRanking =
  (card, candidates) =>
  async ({ call }) => ({
    explanation:
      (await call(
        SYSTEM,
        "Explica los candidatos para esta tarjeta: " +
          JSON.stringify({
            name: card.name.slice(0, 160),
            hours: Number(card.totalHours),
            candidates: candidates.slice(0, 40),
          }),
      )) || "El modelo no devolvió una explicación.",
  });

module.exports = { explainRanking };
