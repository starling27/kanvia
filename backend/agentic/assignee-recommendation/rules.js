// PATRÓN: decisión determinista (sin agente).
// Ordenar candidatos es aritmética sobre datos verificables: no hay incertidumbre que delegar.
const { z } = require("zod");

const inputSchema = z.object({ explain: z.boolean().default(false) }).strict();

const candidateSchema = z.object({
  id: z.string(),
  name: z.string(),
  weeklyHours: z.number(),
  assignedHours: z.number(),
  weeks: z.number().int().nullable(),
  clientMatches: z.number().int(),
  missingEstimates: z.number().int(),
  reason: z.string(),
});

const resultSchema = z.object({
  candidates: z.array(candidateSchema),
  analysis: z.string(),
});

const projected = (c, hours) =>
  c.weeklyHours ? (c.assignedHours + hours) / c.weeklyHours : Infinity;

function rankCandidates(card, people) {
  const hours = Number(card.totalHours);
  const clients = new Set(card.clients.map((c) => c.clientId));
  const candidates = people
    .filter((person) => person.kind !== "VIRTUAL")
    .map((person) => {
      // Lo que ya está en una etapa terminada no ocupa capacidad.
      const open = person.assignments.filter(
        (a) => a.card.column.stageType !== "DONE",
      );
      const candidate = {
        id: person.id,
        name: person.name,
        weeklyHours: Number(person.weeklyHours || 0),
        assignedHours:
          open.reduce(
            (sum, a) => sum + Math.round(Number(a.hours || 0) * 100),
            0,
          ) / 100,
        clientMatches: person.specialities.filter((s) =>
          clients.has(s.clientId),
        ).length,
        missingEstimates: open.filter((a) => a.hours == null).length,
      };
      candidate.weeks = candidate.weeklyHours
        ? Math.ceil(projected(candidate, hours))
        : null;
      candidate.reason = candidate.weeklyHours
        ? `Carga pendiente: ${candidate.assignedHours} h. Capacidad: ${candidate.weeklyHours} h/semana. Clientes coincidentes: ${candidate.clientMatches}.` +
          (candidate.missingEstimates
            ? ` Tareas sin estimar: ${candidate.missingEstimates}.`
            : "")
        : "Falta definir la capacidad semanal.";
      return candidate;
    });
  candidates.sort(
    (a, b) =>
      Number(!a.weeklyHours) - Number(!b.weeklyHours) ||
      b.clientMatches - a.clientMatches ||
      (projected(a, hours) || 0) - (projected(b, hours) || 0) ||
      a.missingEstimates - b.missingEstimates ||
      a.name.localeCompare(b.name, "es"),
  );
  const best = candidates.find((c) => c.weeklyHours);
  return {
    candidates,
    analysis: best
      ? `Primer candidato: ${best.name}, con ${best.weeks} semana(s) proyectada(s) incluyendo esta tarjeta. La asignación la confirma el administrador.`
      : "No hay responsables con capacidad semanal definida.",
  };
}

module.exports = { rankCandidates, inputSchema, resultSchema };
