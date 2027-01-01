/**
 * PATRÓN: Uso de herramientas (Tool use)
 * --------------------------------------------------
 *   Pregunta (persona) → "¿qué tiene vencido Carmen?"
 *   Decisión (modelo)  → qué herramienta pedir y con qué filtros
 *   Consulta (código)  → ejecuta el filtro sobre los datos reales
 *   Respuesta (modelo) → la redacta con lo que volvió
 *   Gate     (código)  → ¿consultó algo?, ¿cita solo tarjetas que vio?
 *
 * Por qué hace falta un modelo: la misma pregunta se escribe de mil formas y
 * ninguna regla las traduce todas a filtros.
 *
 * Por qué hacen falta herramientas: el modelo no conoce tu tablero. Sin ellas
 * responde con soltura sobre datos que no existen.
 *
 * El reparto es el patrón entero: el modelo decide QUÉ consultar y el código
 * responde CUÁNTO hay.
 */
const { createBoardTools } = require("../shared/board-tools");

/** Techo del bucle. Una pregunta normal gasta 2 o 3 pasos: consultar y responder. */
const MAX_STEPS = 5;

// Corto a propósito. Con gemma4:e2b, alargar estas instrucciones hizo que escribiera las
// llamadas como texto en vez de ejecutarlas (de 5 de 5 aciertos a 0). Lo que antes se pedía
// aquí ya lo comprueba el código. Ejercicio: agrega una frase y mide.
const INSTRUCTIONS =
  "Respondes preguntas sobre tableros Kanban usando las herramientas. Responde en español.";

/**
 * RESCATE — el modelo decidió bien qué consultar pero lo escribió en vez de pedirlo:
 * `buscar_tarjetas(columna="Backlog")`. El código lo reconoce, valida los argumentos con el
 * mismo esquema de la herramienta y lo ejecuta.
 */
function parseTextCall(text, tools) {
  const match = String(text)
    .trim()
    .match(/^`*(\w+)\s*[({]([\s\S]*)[)}]`*$/);
  const tool = match && tools[match[1]];
  if (!tool) return undefined;
  const pairs = match[2]
    .replaceAll('<|"|>', '"')
    .matchAll(/(\w+)\s*[=:]\s*(?:"([^"]*)"|'([^']*)'|([^,]+))/g);
  const args = Object.fromEntries(
    [...pairs].map(([, key, double, single, bare]) => {
      const value = double ?? single ?? bare.trim();
      return [
        key,
        ["true", "false"].includes(value) ? value === "true" : value,
      ];
    }),
  );
  const input = tool.inputSchema.safeParse(args);
  return input.success
    ? { name: match[1], tool, input: input.data }
    : undefined;
}

/** El gate no juzga si la respuesta es buena: comprueba lo que se puede comprobar. */
function answerGate(text, seen, toolCalls, known = "") {
  if (!toolCalls) return "El modelo respondió sin consultar el tablero.";
  if (!text) return "El modelo consultó, pero no redactó una respuesta.";
  const unknown = [...new Set(text.match(/(?<![\w-])T\d+\b/g) || [])].filter(
    (ref) => !seen.has(ref),
  );
  if (unknown.length)
    return `El modelo citó tarjetas que no consultó: ${unknown.join(", ")}.`;
  // Un código de tarea que no aparece en ninguna tarjeta ni nota es inventado.
  const invented = known
    ? (text.match(/\b[A-Z]{2,}(?:-\d+)+\b/g) || []).filter(
        (code) => !known.includes(code),
      )
    : [];
  if (invented.length)
    return `El modelo citó códigos que no existen: ${[...new Set(invented)].join(", ")}.`;
  return undefined;
}

// Si ninguna consulta funcionó no hay datos: el texto del modelo no se puede sostener.
// Un modelo pequeño lee "esa persona no existe" y contesta "no tiene tarjetas vencidas".
function failedQueries(calls) {
  const errors = calls.filter((c) => c.output.startsWith('{"error"'));
  if (!calls.length || errors.length < calls.length) return undefined;
  const last = errors.at(-1).output;
  const message = last.match(/"error":"((?:[^"\\]|\\.)*)"/)?.[1];
  return `La consulta no devolvió datos: ${message?.replaceAll('\\"', '"') ?? "error"}`;
}

const askBoard =
  (question, world, options = {}) =>
  async (run) => {
    const { tools, seen } = createBoardTools(world, { question, ...options });
    const weekday = new Date(world.today).toLocaleDateString("es", {
      weekday: "long",
      timeZone: "UTC",
    });
    // El modelo no sabe qué día es: "esta semana" solo significa algo con este dato.
    const asked = `Hoy es ${weekday} ${world.today}.\nPregunta: ${question}`;
    let { text, messages } = await run.loop({
      system: INSTRUCTIONS,
      messages: [{ role: "user", content: asked }],
      tools,
      maxSteps: MAX_STEPS,
      answerLast: true,
    });
    const queries = () => run.trace.flatMap((s) => s.tools || []);
    const written = !queries().length && parseTextCall(text, tools);
    if (written) {
      const output = JSON.stringify(await written.tool.execute(written.input));
      run.note({
        text: "El modelo escribió la llamada como texto; la ejecutó el código.",
        tools: [
          {
            name: written.name,
            input: JSON.stringify(written.input),
            output: output.slice(0, 2000),
          },
        ],
      });
      text = await run.call(
        INSTRUCTIONS + " La consulta ya está hecha: responde con su resultado.",
        `${asked}\nResultado de ${written.name}: ${output.slice(0, 6000)}`,
      );
    }
    const calls = queries();
    // Consultó pero no redactó: una llamada más, ya sin herramientas y con lo que volvió.
    if (!text && calls.length && !failedQueries(calls)) {
      // De la conversación y no de la traza: la traza recorta cada resultado.
      const results = messages
        .filter((m) => m.role === "tool")
        .flatMap((m) => m.content)
        .map((p) => `${p.toolName}: ${JSON.stringify(p.output?.value)}`)
        .join("\n");
      text = await run.call(
        INSTRUCTIONS + " La consulta ya está hecha: responde con su resultado.",
        `${asked}\nResultados:\n${results.slice(0, 12000)}`,
      );
    }
    const problem =
      failedQueries(calls) ||
      answerGate(
        text,
        seen,
        calls.length,
        JSON.stringify([world.cards, world.boards]),
      );
    // Pase lo que pase con el texto, las tarjetas consultadas son datos reales.
    const evidence = world.cards.filter((c) => seen.has(c.ref));
    return problem
      ? {
          aiUsed: false,
          explanation: null,
          aiNote: problem + " No se muestra su respuesta.",
          evidence,
        }
      : // La pantalla muestra texto plano: se quitan las marcas de formato.
        { explanation: text.replace(/\*\*|\\(?=_)/g, ""), evidence };
  };

module.exports = {
  askBoard,
  answerGate,
  parseTextCall,
  INSTRUCTIONS,
  MAX_STEPS,
};
