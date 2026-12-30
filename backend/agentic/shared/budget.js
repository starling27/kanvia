// Cupo de llamadas: cada llamada al modelo se reserva antes de hacerla, de forma atómica.
const readBudget = (prisma) =>
  prisma.aiBudget.findUniqueOrThrow({ where: { id: "main" } });

async function reserveCall(prisma) {
  const reserved = await prisma.aiBudget.updateMany({
    where: { id: "main", enabled: true, remainingCalls: { gt: 0 } },
    data: { remainingCalls: { decrement: 1 } },
  });
  return reserved.count === 1;
}

module.exports = { readBudget, reserveCall };
