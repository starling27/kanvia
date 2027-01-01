// PATRÓN: decisión determinista (sin agente).
// El nivel de riesgo sale de fechas, etapas y responsables; las notas libres quedan para el agente.
const { z } = require("zod");

const BLOCKED_HIGH_DAYS = 3;
const STALE_DAYS = 7;

const inputSchema = z.object({ explain: z.boolean().default(false) }).strict();

const riskSchema = z.object({
  level: z.enum(["alto", "medio", "bajo", "indeterminado"]),
  summary: z.string(),
  findings: z.array(
    z.object({
      cardId: z.string(),
      name: z.string(),
      severity: z.enum(["alto", "medio"]),
      evidence: z.string(),
      action: z.string(),
    }),
  ),
});

function cardFindings(card) {
  const found = [];
  const add = (severity, evidence, action) =>
    found.push({
      cardId: card.id,
      name: card.name,
      severity,
      evidence,
      action,
    });
  const late = card.assignments.filter(
    (a) => a.overdue && a.kind !== "VIRTUAL",
  );
  const externalLate = card.assignments.filter(
    (a) => a.overdue && a.kind === "VIRTUAL",
  );
  if (externalLate.length)
    add(
      "alto",
      "Compromiso externo vencido: " +
        externalLate.map((a) => `${a.name} (${a.dueDate})`).join(", "),
      "Hacer seguimiento con el equipo externo y confirmar una nueva fecha o su cumplimiento.",
    );
  if (
    card.stageType !== "DONE" &&
    card.assignments.some(
      (a) => a.kind === "VIRTUAL" && !a.dueDate && !a.completed,
    )
  )
    add(
      "medio",
      "Compromiso de equipo externo sin fecha.",
      "Acordar la fecha con el equipo externo.",
    );
  if (late.length)
    add(
      "alto",
      "Compromiso vencido: " +
        late.map((a) => `${a.name} (${a.dueDate})`).join(", "),
      "Confirmar cumplimiento o acordar una nueva fecha.",
    );
  if (card.stageType === "BLOCKED")
    add(
      card.stageDays >= BLOCKED_HIGH_DAYS ? "alto" : "medio",
      `Bloqueada desde hace ${card.stageDays} día(s).`,
      "Identificar qué la bloquea y quién lo destraba.",
    );
  if (card.stageType === "IN_PROGRESS") {
    if (!card.assignments.length)
      add("medio", "En desarrollo sin responsable.", "Asignar responsable.");
    if (card.assignments.some((a) => !a.dueDate && !a.completed))
      add("medio", "Compromiso sin fecha.", "Acordar la fecha de la etapa.");
    if (card.stageDays >= STALE_DAYS)
      add(
        "medio",
        `${card.stageDays} días en desarrollo.`,
        "Revisar el avance y dividir la tarea si hace falta.",
      );
  }
  return found;
}

function assessRisk(report) {
  const findings = report.cards
    .flatMap(cardFindings)
    .sort((a, b) => a.severity.localeCompare(b.severity));
  const level = findings.some((f) => f.severity === "alto")
    ? "alto"
    : findings.length
      ? "medio"
      : !report.totalCards || report.unknownStages
        ? "indeterminado"
        : "bajo";
  const summary = !report.totalCards
    ? "Agrega tareas para evaluar el proyecto."
    : `Riesgo ${level}. ${findings.length} hallazgo(s) en ${new Set(findings.map((f) => f.cardId)).size} tarea(s).` +
      (report.unknownStages
        ? ` Hay ${report.unknownStages} tarea(s) en etapas sin clasificar.`
        : "");
  return { level, summary, findings };
}

module.exports = {
  assessRisk,
  inputSchema,
  riskSchema,
  BLOCKED_HIGH_DAYS,
  STALE_DAYS,
};
