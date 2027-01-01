// Gate en código: el modelo no puede verificarse a sí mismo. Devuelve qué corregir, no un "no".
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function reportGate(text, report, risk) {
  const problems = [];
  if (!text) return "El informe está vacío.";

  const known = new Set([report.board.id, ...report.cards.map((c) => c.id)]);
  const cited = [
    ...[...text.matchAll(/\[([^\]\n]{1,80})\]/g)].map((m) => m[1]),
    ...(text.match(UUID) || []),
  ];
  const unknown = [...new Set(cited.filter((id) => !known.has(id)))];
  if (unknown.length)
    problems.push(
      `Estas citas no son tarjetas del tablero: ${unknown.join(", ")}. Cita solo IDs de los datos, entre corchetes.`,
    );

  const invented = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].filter(
    (m) =>
      report.progress == null ||
      Number(m[1].replace(",", ".")) !== report.progress,
  );
  if (invented.length)
    problems.push(
      `Porcentajes no calculados por el servidor: ${invented.map((m) => m[0]).join(", ")}. ` +
        (report.progress == null
          ? "No escribas porcentajes."
          : `El único permitido es ${report.progress}%.`),
    );

  const levels = [
    ...text.matchAll(/riesgo\s*\**\s*:\s*\**\s*(alto|medio|bajo|indeterminado)/gi),
  ].map((m) => m[1].toLowerCase());
  if (!levels.length || levels.some((level) => level !== risk.level))
    problems.push(
      `Debe incluir la línea "Riesgo: ${risk.level}" y no declarar otro nivel.`,
    );

  return problems.length ? problems.join("\n") : undefined;
}

module.exports = { reportGate };
