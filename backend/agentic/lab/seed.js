/**
 * Carga lab/world.js en una base VACÍA, para probar los patrones en la pantalla.
 *
 *   npm run lab:seed                carga en una base vacía
 *   node backend/agentic/lab/seed.js --agregar
 *                                   suma el ejemplo a una base con datos
 *
 * Con --agregar los tableros se llaman "[Ejemplo] …" y no se modifica nada existente.
 * Sin --agregar se niega si ya hay tableros.
 */
require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");
const { world } = require("./world");
const { MEANING } = require("../shared/world");

const DAY = 86400000;
const ADD = process.argv.includes("--agregar");
const boardName = (name) => (ADD ? "[Ejemplo] " : "") + name;
const STAGES = Object.entries(MEANING).filter(([type]) => type !== "OTHER");

async function main() {
  const prisma = new PrismaClient();
  try {
    const found = await prisma.board.count(
      ADD ? { where: { name: { startsWith: "[Ejemplo] " } } } : undefined,
    );
    if (found)
      throw new Error(
        ADD
          ? "El ejemplo ya está cargado: no se cargó nada."
          : "La base ya tiene tableros: no se cargó nada.",
      );
    // El mundo tiene fecha fija; aquí se desplaza para que "vencido" siga siéndolo hoy.
    const today = new Date(new Date().toISOString().slice(0, 10));
    const shift = today - new Date(world.today);
    const day = (iso) => new Date(+new Date(iso) + shift);

    await prisma.$transaction(async (tx) => {
      const people = {};
      for (const [color, p] of world.people.entries())
        people[p.name] = await tx.person.create({ data: { ...p, color } });
      const clients = {};
      for (const name of new Set(world.cards.flatMap((c) => c.clients)))
        clients[name] = await tx.client.create({ data: { name } });

      for (const name of new Set(world.cards.map((c) => c.board))) {
        const cards = world.cards.filter((c) => c.board === name);
        const board = await tx.board.create({
          data: {
            name: boardName(name),
            // Un tablero secundario para poder probar "Riesgo del proyecto".
            type: name === "Pagos" ? "SECONDARY" : "PRIMARY",
            columns: {
              create: STAGES.map(([stageType, meaning], position) => ({
                name:
                  world.cards.find((c) => c.meaning === meaning)?.column ??
                  meaning,
                stageType,
                position,
                color: position,
              })),
            },
            lanes: { create: [{ name: "Normal", position: 0 }] },
          },
          include: { columns: true, lanes: true },
        });
        const lane = board.lanes[0];
        for (const [position, c] of cards.entries()) {
          const column = board.columns.find(
            (x) => MEANING[x.stageType] === c.meaning,
          );
          const createdAt = new Date(+today - c.stageDays * DAY);
          await tx.card.create({
            data: {
              name: c.name,
              jira: c.jira,
              description: c.description,
              totalHours: c.hours,
              boardId: board.id,
              columnId: column.id,
              laneId: lane.id,
              position,
              createdAt,
              clients: {
                create: c.clients.map((x) => ({ clientId: clients[x].id })),
              },
              assignments: {
                create: c.assignees.map((a) => ({
                  personId: people[a.name].id,
                  hours: a.hours,
                  dueDate: a.dueDate && day(a.dueDate),
                  completedAt: a.completed ? day(a.dueDate) : null,
                })),
              },
              events: {
                create: [
                  {
                    type: "CREATED",
                    createdAt,
                    data: {
                      name: c.name,
                      jira: c.jira,
                      column: {
                        id: column.id,
                        name: column.name,
                        color: column.color,
                      },
                      lane: { id: lane.id, name: lane.name },
                      totalHours: c.hours,
                      people: c.assignees.map((a) => ({
                        id: people[a.name].id,
                        name: a.name,
                        hours: a.hours,
                        date: a.dueDate
                          ? day(a.dueDate).toISOString().slice(0, 10)
                          : "",
                      })),
                      archived: false,
                    },
                  },
                  ...c.notes.map((n) => ({
                    type: "NOTE",
                    createdAt: day(n.at),
                    data: {
                      text: n.text,
                      columnId: column.id,
                      laneId: lane.id,
                    },
                  })),
                ],
              },
            },
          });
        }
      }
    });
    console.log(`Ejemplo cargado: ${world.cards.length} tarjetas.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
