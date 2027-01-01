const { error } = require("../domain/card");

// Las escrituras de tarjetas pueden concurrir entre sí. Los cambios del catálogo
// o de reglas toman el bloqueo exclusivo antes de cualquier otro bloqueo.
async function lockPolicy(tx, exclusive = false) {
  if (exclusive)
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(70814, 1)`;
  else await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock_shared(70814, 1)`;
}
const isVirtual = (person) => person?.kind === "VIRTUAL";
const allowsVirtual = (column) =>
  !!column.allowVirtualAssignees && column.stageType !== "IN_PROGRESS";

async function checkAssignments(
  tx,
  column,
  assignments,
  { allowArchivedReal = false } = {},
) {
  const people = await tx.person.findMany({
    where: { id: { in: assignments.map((a) => a.personId) } },
  });
  const byId = new Map(people.map((p) => [p.id, p]));
  const virtuals = assignments.filter((a) => isVirtual(byId.get(a.personId)));
  if (virtuals.length && virtuals.length !== assignments.length)
    throw error(400, "No se pueden mezclar responsables reales y virtuales");
  if (virtuals.length && !allowsVirtual(column))
    throw error(
      409,
      "Esta columna no admite responsables virtuales. Retírelos antes de continuar.",
    );
  for (const assignment of assignments) {
    const person = byId.get(assignment.personId);
    if (
      !person ||
      (person.archivedAt && (!allowArchivedReal || isVirtual(person)))
    )
      throw error(400, "Responsable no disponible");
    if (isVirtual(person) && assignment.hours != null)
      throw error(400, "Los responsables virtuales no admiten horas asignadas");
  }
  return people;
}

async function checkUserPerson(tx, personId) {
  if (!personId) return;
  const person = await tx.person.findUnique({ where: { id: personId } });
  if (!person || person.archivedAt)
    throw error(400, "Responsable no disponible");
  if (isVirtual(person))
    throw error(
      400,
      "Un responsable virtual no puede vincularse a una cuenta de acceso",
    );
}

module.exports = {
  lockPolicy,
  checkAssignments,
  checkUserPerson,
  isVirtual,
  allowsVirtual,
};
