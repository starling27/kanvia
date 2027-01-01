// Arithmetic uses hundredths of an hour. The public JSON format stores decimal hours.
export function units(value) {
  if (value == null || value === "") return null;
  const text = String(value).trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) return NaN;
  const [whole, fraction = ""] = text.split(".");
  const n = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(n) && Math.round((n / 100) * 100) === n ? n : NaN;
}
const decimal = new Intl.NumberFormat("es-ES", {
  maximumFractionDigits: 2,
  useGrouping: false,
});
export const hoursText = (h) => decimal.format(h) + " h";
export function percentage(part, total) {
  if (!total || part == null || !Number.isFinite(part)) return "—";
  const raw = (part / total) * 100;
  if (raw > 0 && raw < 0.005) return "<0,01 %";
  if (part < total && raw > 99.995) return ">99,99 %";
  return decimal.format(raw) + " %";
}
export function distribution(totalHours, links) {
  const total = units(totalHours),
    parts = links.map((l) => units(l.hours));
  const used = parts.reduce((a, n) => a + (n ?? 0), 0);
  const remaining = total - used;
  let error = "";
  if (total === 0 || Number.isNaN(total))
    error =
      "La complejidad debe ser mayor que cero y tener hasta dos decimales.";
  else if (!Number.isSafeInteger(used))
    error = "Usa horas positivas o cero y hasta dos decimales por persona.";
  else if (total == null && parts.some((n) => n != null))
    error = "Indica las horas totales para calcular los porcentajes.";
  else if (remaining < 0)
    error =
      "Sobran " +
      hoursText(-remaining / 100) +
      ". Reduce las horas asignadas o aumenta la complejidad.";
  return { total, parts, used, remaining, error };
}
export function checkDistribution(total, links) {
  if (
    (total != null && typeof total !== "number") ||
    links.some((l) => l.hours != null && typeof l.hours !== "number") ||
    distribution(total, links).error
  )
    throw Error("Distribución inválida");
}
export function shareLabel(person, total) {
  if (person.kind === "VIRTUAL")
    return "Virtual · Horas y porcentaje: no aplica";
  return person.hours == null
    ? "Sin asignación de horas"
    : hoursText(person.hours) +
        " · " +
        percentage(units(person.hours), units(total));
}
