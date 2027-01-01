// EL MUNDO — lo que un agente puede llegar a ver, como datos simples y sin base de datos.
// El laboratorio usa uno de ejemplo (lab/world.js); la aplicación lo arma aquí con datos reales.
const { projectProgress } = require("../project-risk/progress");

const MEANING = {
  BACKLOG: "pendiente",
  IN_PROGRESS: "en_desarrollo",
  BLOCKED: "bloqueada",
  DONE: "terminada",
  OTHER: "sin_clasificar",
};

// Las herramientas comparan referencias sin mayúsculas ni acentos.
const refKey = (value) =>
  String(value).normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

function buildWorld(boards, people, now = new Date()) {
  // Cuántas tarjetas usan cada código propio: solo uno único sirve como referencia.
  const uses = new Map();
  for (const c of boards.flatMap((board) => board.cards))
    if (c.jira) {
      const key = refKey(c.jira);
      uses.set(key, (uses.get(key) || 0) + 1);
    }
  // Reservar también los JIRA que aparecen después o están duplicados:
  // una referencia automática nunca debe hacerse pasar por un código real.
  const reservedRefs = new Set(uses.keys());

  // Relación entre tableros, igual que en la pantalla: un tablero secundario es el
  // proyecto de las tarjetas principales que tienen su mismo código JIRA.
  const summaries = boards.map((board) => {
    const done = new Set(
      board.columns.filter((c) => c.stageType === "DONE").map((c) => c.id),
    );
    return {
      name: board.name,
      type: board.type,
      jira: board.jira || null,
      total: board.cards.length,
      done: board.cards.filter((c) => done.has(c.columnId)).length,
      columns: [...board.columns]
        .filter((c) => !c.archivedAt)
        .sort((a, z) => a.position - z.position)
        .map((c) => c.name),
    };
  });
  const projectsOf = (jira) =>
    summaries
      .filter(
        (b) =>
          b.type === "SECONDARY" &&
          b.jira &&
          jira &&
          refKey(b.jira) === refKey(jira),
      )
      .map(({ name, total, done }) => ({
        nombre: name,
        tareas: total,
        terminadas: done,
      }));

  const cards = boards
    .flatMap((board) => {
      const clients = new Map(
        board.cards.map((c) => [c.id, c.clients.map((x) => x.client.name)]),
      );
      return projectProgress(board, now).cards.map((c) => ({
        id: c.id,
        name: c.name,
        code: c.jira && uses.get(refKey(c.jira)) === 1 ? c.jira : null,
        jira: c.jira || board.jira || null,
        description: c.description,
        board: board.name,
        // Tarea de un tablero secundario: a qué proyecto pertenece.
        project: board.type === "SECONDARY" ? board.jira || null : null,
        // Tarjeta de un tablero principal: sus tableros de proyecto (vacío si no tiene).
        secondary: board.type === "PRIMARY" ? projectsOf(c.jira) : undefined,
        column: c.column,
        meaning: MEANING[c.stageType],
        stageDays: c.stageDays,
        hours: c.hours,
        clients: clients.get(c.id),
        assignees: c.assignments.map((a) => ({
          name: a.name,
          kind: a.kind,
          hours: a.hours,
          dueDate: a.dueDate,
          completed: a.completed,
          overdue: a.overdue,
        })),
        notes: c.notes.map((n) => ({
          at: new Date(n.at).toISOString().slice(0, 10),
          text: n.text,
        })),
      }));
    })
    // Un UUID gasta tokens y un modelo pequeño lo copia mal. Si la tarjeta tiene un código
    // propio, ese es su nombre: con dos (T9 y ABC-09) el modelo abre una por la otra.
    .map(({ code, ...card }, i) => {
      let ref = code;
      if (!ref) {
        let number = i + 1;
        while (reservedRefs.has(refKey("T" + number))) number++;
        ref = "T" + number;
      }
      reservedRefs.add(refKey(ref));
      return { ref, ...card };
    });
  return {
    today: now.toISOString().slice(0, 10),
    boards: summaries,
    cards,
    people,
  };
}

async function loadWorld(prisma) {
  const [boards, people] = await prisma.$transaction(
    [
      prisma.board.findMany({
        where: { archivedAt: null },
        orderBy: { name: "asc" },
        include: {
          columns: true,
          cards: {
            where: { archivedAt: null },
            orderBy: { createdAt: "asc" },
            include: {
              assignments: { include: { person: true } },
              clients: { include: { client: true } },
              events: { orderBy: [{ createdAt: "asc" }, { sequence: "asc" }] },
            },
          },
        },
      }),
      prisma.person.findMany({
        where: { archivedAt: null },
        orderBy: { name: "asc" },
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return buildWorld(
    boards,
    people.map((p) => ({
      name: p.name,
      kind: p.kind || "REAL",
      weeklyHours: p.weeklyHours == null ? null : Number(p.weeklyHours),
    })),
  );
}

module.exports = { MEANING, buildWorld, loadWorld };
