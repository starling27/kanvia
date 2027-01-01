// HERRAMIENTAS DE CONSULTA — las comparten Tool use y ReAct. Ninguna escribe.
//
// El modelo nunca toca los datos: pide una herramienta con argumentos y este código responde.
// Lo que el modelo lee para decidir es `description`, `inputSchema` y lo que devuelve `execute`.
// Cambiar esos textos cambia su conducta tanto como cambiar el prompt.
const { z } = require("zod");
const { MEANING } = require("./world");

const MAX_RESULTS = 20;
// Una descripción larga llena el contexto y frena un modelo local. Las notas van completas.
const MAX_DESCRIPTION = 500;
// Más allá del detalle completo, los demás resultados van en una lista corta.
const MAX_LISTED = 100;
const PROJECT_WORDS = /\b(secundari\w*|proyectos?|tareas?)\b/;
const BOARD_TYPE = { PRIMARY: "principal", SECONDARY: "secundario" };
const DATE_WORDS =
  /\b(hoy|manana|ayer|semanas?|mes|meses|quincena|desde|hasta|antes|despues|entre|proxim\w*|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b|\d{1,4}[-/]\d{1,2}/;

const plain = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

// "carmen" encuentra a "Carmen Vidal"; "Carmen Vidales" no encuentra a nadie.
const matches = (text, query) =>
  plain(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => plain(text).includes(word));

// Coincidencia parcial: ordena por cuántas palabras de la consulta aparecen en el texto.
function rank(cards, query, text) {
  const words = plain(query)
    .split(/[^\p{L}\p{N}-]+/u)
    .filter((w) => w.length > 3)
    .map((w) => w.replace(/s$/, ""));
  const score = (c) => words.filter((w) => plain(text(c)).includes(w)).length;
  return cards.filter(score).sort((a, b) => score(b) - score(a));
}

const summary = (card) => ({
  ref: card.ref,
  nombre: card.name,
  jira: card.jira,
  tablero: card.board,
  etapa: card.column,
  significado: card.meaning,
  diasEnEtapa: card.stageDays,
  ...(card.project ? { proyecto: card.project } : {}),
  ...(card.secondary
    ? {
        tableroSecundario: card.secondary.length ? card.secondary : "no tiene",
      }
    : {}),
  horas: card.hours,
  clientes: card.clients,
  responsables: card.assignees.map((a) => ({
    nombre: a.name,
    tipo: a.kind === "VIRTUAL" ? "virtual" : "real",
    vence: a.dueDate,
    vencida: a.overdue,
    cumplida: a.completed,
  })),
});

/**
 * @param world  datos que se pueden consultar
 * @param options.actionableErrors  si es false, un nombre inexistente o unos filtros
 *        imposibles devuelven una lista vacía en vez de avisar. Es el interruptor del laboratorio: un error mudo parece un dato.
 *
 * `seen` son las tarjetas devueltas y `opened` las leídas a fondo: con eso el código
 * comprueba después que el modelo no cite algo que nunca consultó.
 */
function createBoardTools(world, { actionableErrors = true, question } = {}) {
  const seen = new Set();
  const opened = new Set();
  const names = [
    ...new Set([
      ...world.people.map((p) => p.name),
      ...world.cards.flatMap((c) => c.assignees.map((a) => a.name)),
    ]),
  ];
  const clients = [...new Set(world.cards.flatMap((c) => c.clients))];
  // Los tableros y columnas son los del usuario, con sus propios nombres.
  const boards = [
    ...new Set([
      ...(world.boards || []).map((b) => b.name),
      ...world.cards.map((c) => c.board),
    ]),
  ];
  const columns = [
    ...new Set([
      ...(world.boards || []).flatMap((b) => b.columns),
      ...world.cards.map((c) => c.column),
    ]),
  ];

  const unknown = (kind, query, available) =>
    actionableErrors && query && !available.some((name) => matches(name, query))
      ? {
          error: `No existe ${kind} "${query}". No equivale a "sin tarjetas".`,
          disponibles: available,
        }
      : null;

  const buscar_tarjetas = {
    description:
      "Busca tarjetas en todos los tableros y devuelve el total y un resumen de cada una. " +
      "Los filtros se combinan; omite los que no necesites. No incluye las notas: para leerlas usa ver_tarjeta.",
    inputSchema: z.object({
      texto: z
        .string()
        .nullish()
        .describe(
          'Palabras del nombre, la descripción o el código. ej: "factura"',
        ),
      jira: z
        .string()
        .nullish()
        .describe(
          'Código exacto de la tarjeta o de su proyecto. ej: "ABC-12"',
        ),
      responsable: z.string().nullish().describe('Nombre. ej: "Marta"'),
      cliente: z.string().nullish().describe("Nombre del cliente"),
      tablero: z.string().nullish().describe("Nombre del tablero"),
      columna: z
        .string()
        .nullish()
        .describe(
          "Nombre de la columna tal como lo llama el usuario. Prefiérelo si la pregunta nombra una columna",
        ),
      significado: z
        .enum(Object.values(MEANING))
        .nullish()
        .describe("Qué significa la etapa donde está la tarjeta"),
      soloVencidas: z
        .boolean()
        .nullish()
        .describe(
          "true: solo con un compromiso vencido y sin cumplir. No necesita fechas",
        ),
      sinResponsable: z
        .boolean()
        .nullish()
        .describe("true: sin desarrollador real; incluye tarjetas con equipos virtuales"),
      tieneTableroSecundario: z
        .boolean()
        .nullish()
        .describe(
          "Solo tarjetas de tableros principales. false: las que NO tienen tablero secundario (de proyecto); true: las que sí",
        ),
      venceDesde: z.string().nullish().describe("Fecha AAAA-MM-DD, inclusive"),
      venceHasta: z.string().nullish().describe("Fecha AAAA-MM-DD, inclusive"),
    }),
    execute: async (f) => {
      const notices = [];
      // Error frecuente: pedir como tablero lo que es una columna. No hay duda de qué quiso
      // decir, así que se corrige y se avisa.
      if (
        actionableErrors &&
        f.tablero &&
        !boards.some((b) => matches(b, f.tablero)) &&
        columns.some((c) => matches(c, f.tablero))
      ) {
        notices.push(`"${f.tablero}" es una columna, no un tablero.`);
        f = { ...f, columna: f.tablero, tablero: null };
      }
      const problem =
        unknown("la persona", f.responsable, names) ||
        unknown("el cliente", f.cliente, clients) ||
        unknown("el tablero", f.tablero, boards) ||
        unknown("la columna", f.columna, columns);
      if (problem) return problem;
      // Un modelo pequeño rellena las fechas con "hoy" aunque nadie hable de fechas, y
      // entonces no encuentra nada. Si la pregunta no menciona un momento, se ignoran.
      if (
        actionableErrors &&
        question &&
        !DATE_WORDS.test(plain(question)) &&
        (f.venceDesde || f.venceHasta)
      ) {
        f = { ...f, venceDesde: null, venceHasta: null };
        notices.push("Se ignoraron las fechas: la pregunta no las pide.");
      }
      // Lo vencido siempre es anterior a hoy: con venceDesde de hoy en adelante daría 0,
      // y el modelo lo leería como "no hay ninguna". Se corrige el filtro y se avisa.
      if (actionableErrors && f.soloVencidas && f.venceDesde >= world.today) {
        f = { ...f, venceDesde: null };
        notices.push("Se ignoró venceDesde: contradice soloVencidas.");
      }
      // Igual que con las fechas: un false puesto "por rellenar" escondería tarjetas.
      if (
        actionableErrors &&
        question &&
        f.tieneTableroSecundario != null &&
        !PROJECT_WORDS.test(plain(question))
      ) {
        f = { ...f, tieneTableroSecundario: null };
        notices.push(
          "Se ignoró tieneTableroSecundario: la pregunta no lo pide.",
        );
      }
      // Persona, vencimiento y fechas deben cumplirse en la misma asignación:
      // "vencidas de Carmen" no incluye una tarjeta de Carmen que venció para Luis.
      const byAssignment =
        f.responsable || f.soloVencidas || f.venceDesde || f.venceHasta;
      const text = (c) => [c.name, c.description, c.jira, c.ref].join(" ");
      const filtered = world.cards.filter(
        (c) =>
          (!f.jira ||
            [c.jira, c.project].some(
              (code) => code && plain(code) === plain(f.jira).trim(),
            )) &&
          (f.tieneTableroSecundario == null ||
            (c.secondary &&
              c.secondary.length > 0 === f.tieneTableroSecundario)) &&
          (!f.cliente || c.clients.some((name) => matches(name, f.cliente))) &&
          (!f.significado || c.meaning === f.significado) &&
          (!f.tablero || matches(c.board, f.tablero)) &&
          (!f.columna || matches(c.column, f.columna)) &&
          (!f.sinResponsable ||
            !c.assignees.some((a) => a.kind !== "VIRTUAL")) &&
          (!byAssignment ||
            c.assignees.some(
              (a) =>
                (!f.responsable || matches(a.name, f.responsable)) &&
                (!f.soloVencidas || a.overdue) &&
                (!f.venceDesde || (a.dueDate && a.dueDate >= f.venceDesde)) &&
                (!f.venceHasta || (a.dueDate && a.dueDate <= f.venceHasta)),
            )),
      );
      let found = filtered.filter((c) => !f.texto || matches(text(c), f.texto));
      // Sin coincidencia completa, sirve la parcial: primero las que comparten más palabras.
      if (actionableErrors && f.texto && !found.length) {
        found = rank(filtered, f.texto, text);
        if (found.length)
          notices.push(
            "Ninguna contiene todas las palabras; estas contienen algunas.",
          );
      }
      const shown = found.slice(0, MAX_RESULTS);
      // El resto va resumido: una respuesta de "cuáles" necesita la lista completa.
      const rest = found.slice(MAX_RESULTS, MAX_RESULTS + MAX_LISTED);
      [...shown, ...rest].forEach((c) => seen.add(c.ref));
      if (rest.length)
        notices.push(
          `Las primeras ${MAX_RESULTS} van completas y las demás en "restantes".`,
        );
      if (found.length > shown.length + rest.length)
        notices.push("Hay más tarjetas sin listar. Agrega filtros.");
      return {
        total: found.length,
        ...(notices.length ? { aviso: notices.join(" ") } : {}),
        tarjetas: shown.map(summary),
        ...(rest.length
          ? {
              restantes: rest.map((c) => ({
                ref: c.ref,
                nombre: c.name,
                tablero: c.board,
              })),
            }
          : {}),
      };
    },
  };

  const ver_tarjeta = {
    description:
      "Lee una tarjeta completa por su ref: descripción y notas del equipo, en orden de fecha.",
    inputSchema: z.object({
      ref: z
        .string()
        .describe('Referencia que devolvió una búsqueda. ej: "T25"'),
    }),
    execute: async ({ ref }) => {
      const asked = plain(ref).trim();
      // Las notas hablan de códigos JIRA: si el modelo lo usa como ref y es único, se acepta.
      const byJira = world.cards.filter(
        (c) => c.jira && plain(c.jira) === asked,
      );
      const card =
        world.cards.find((c) => plain(c.ref) === asked) ||
        (byJira.length === 1 ? byJira[0] : null);
      if (!card)
        return {
          error: `No existe la tarjeta ${ref}. Las refs salen de buscar_tarjetas; no las inventes.`,
        };
      seen.add(card.ref);
      opened.add(card.ref);
      return {
        ...summary(card),
        descripcion:
          card.description.length > MAX_DESCRIPTION
            ? card.description.slice(0, MAX_DESCRIPTION) + "… (recortada)"
            : card.description,
        notas: card.notes.map((n) => ({ fecha: n.at, texto: n.text })),
      };
    },
  };

  const consultar_carga = {
    description:
      "Horas pendientes, capacidad semanal y compromisos vencidos por persona. " +
      "No cuenta equipos virtuales, lo cumplido ni lo terminado. Las sumas ya están hechas: no las recalcules.",
    inputSchema: z.object({
      responsable: z
        .string()
        .nullish()
        .describe("Nombre; omítelo para ver a todas las personas"),
    }),
    execute: async ({ responsable }) => {
      const problem = unknown("la persona", responsable, names);
      if (problem) return problem;
      return {
        personas: names
          .filter(
            (name) =>
              world.people.some(
                (p) => p.name === name && p.kind !== "VIRTUAL",
              ) ||
              world.cards.some((c) =>
                c.assignees.some(
                  (a) => a.name === name && a.kind !== "VIRTUAL",
                ),
              ),
          )
          .filter((name) => !responsable || matches(name, responsable))
          .map((name) => {
            const pending = world.cards
              .filter((c) => c.meaning !== "terminada")
              .flatMap((c) => c.assignees)
              .filter(
                (a) => a.name === name && a.kind !== "VIRTUAL" && !a.completed,
              );
            return {
              nombre: name,
              horasPendientes: pending.reduce((n, a) => n + (a.hours || 0), 0),
              tarjetasPendientes: pending.length,
              sinEstimar: pending.filter((a) => a.hours == null).length,
              vencidas: pending.filter((a) => a.overdue).length,
              horasPorSemana:
                world.people.find((p) => p.name === name)?.weeklyHours ?? null,
            };
          }),
      };
    },
  };

  const consultar_tableros = {
    description:
      "Lista los tableros: si son principales o secundarios (de proyecto), su código, cuántas tarjetas tienen y cuántas están terminadas.",
    inputSchema: z.object({
      tipo: z
        .enum(Object.values(BOARD_TYPE))
        .nullish()
        .describe("Omítelo para ver todos"),
    }),
    execute: async ({ tipo }) => {
      const tableros = (world.boards || [])
        .filter((b) => !tipo || BOARD_TYPE[b.type] === tipo)
        .map((b) => ({
          nombre: b.name,
          tipo: BOARD_TYPE[b.type],
          jira: b.jira,
          tarjetas: b.total,
          terminadas: b.done,
        }));
      return { total: tableros.length, tableros };
    },
  };

  return {
    tools: {
      buscar_tarjetas,
      ver_tarjeta,
      consultar_carga,
      consultar_tableros,
    },
    seen,
    opened,
  };
}

module.exports = { createBoardTools, summary, plain, rank };
