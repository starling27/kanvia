/**
 * PATRÓN: ReAct (razonar → actuar → observar → razonar…)
 * --------------------------------------------------
 * Una tarjeta está detenida. ¿Por qué? Su nota dice que espera a otra tarjeta,
 * la nota de esa habla de un certificado, y el certificado es otra tarjeta que
 * nadie tiene asignada.
 *
 * Por qué hace falta un modelo: la pista es una frase escrita por una persona.
 * No hay un campo "bloqueada por" que se pueda recorrer.
 *
 * Por qué hace falta un bucle: hasta leer una nota no se sabe qué buscar
 * después. No se puede escribir el plan por adelantado.
 *
 * Diferencia con Tool use: allí las consultas salen de la pregunta; aquí cada
 * consulta sale de lo que se observó en la anterior.
 *
 * Tres capas:
 *   1. Prompt: objetivo y criterio de cierre, no un guion.
 *   2. Herramientas: consultas, más `entregar_diagnostico`, que valida en código.
 *   3. Límites: máximo de pasos y parada solo cuando el diagnóstico es válido.
 */
const { z } = require("zod");
const { createBoardTools, plain, rank } = require("../shared/board-tools");

/** Techo del bucle. Con gemma4:e2b, tres tarjetas encadenadas gastaron entre 9 y 12 pasos. */
const MAX_STEPS = 15;
/** Veces que se le insiste si se detiene sin haber entregado un diagnóstico válido. */
const MAX_NUDGES = 5;

// Concreto a propósito: un "sigue" genérico hace que el modelo pequeño vuelva a narrar.
const notFinished = (lastRef) =>
  "No hay un diagnóstico registrado. No expliques lo que harás: responde solo con una llamada a herramienta. " +
  `La última tarjeta que leíste es ${lastRef}. Si espera algo, usa buscar_tarjetas con esa palabra. ` +
  `Si ya no espera a otra, usa entregar_diagnostico con causaRef "${lastRef}".`;

const INSTRUCTIONS =
  "Investigas por qué una tarjeta Kanban está detenida y encuentras la causa raíz. " +
  "Trabaja en ciclos: lee una tarjeta, observa qué espera según sus notas y sigue esa pista hasta otra tarjeta. " +
  "Las notas pueden nombrar un código JIRA o solo describir el trabajo con palabras: busca por una sola palabra clave si no hay código. " +
  "Has llegado a la causa raíz cuando la tarjeta que estás leyendo ya no espera a otra. " +
  "Una tarjeta terminada no detiene a nadie. " +
  "Registra la conclusión con entregar_diagnostico; si devuelve errores, corrígelos y vuelve a entregarla. " +
  "Escribe en español.";

const diagnosisSchema = z.object({
  causaRef: z
    .string()
    .describe(
      'Tarjeta donde está la causa raíz. ej: "T25". Puede ser la inicial',
    ),
  explicacion: z
    .string()
    .describe("La cadena completa, de la tarjeta inicial a la causa raíz"),
  faltante: z
    .string()
    .describe(
      'Una sola palabra: lo que falta para que causaRef avance. ej: "factura"',
    ),
  evidencias: z
    .array(
      z.object({
        ref: z.string(),
        cita: z
          .string()
          .describe("Frase copiada literalmente de una nota o descripción"),
      }),
    )
    .describe(
      "Una por eslabón, en orden: la primera de la tarjeta inicial y la última de causaRef. Vacío solo si no hay notas",
    ),
  accion: z.string().describe("Qué conviene hacer primero, en una frase"),
});

const squash = (text) => plain(text).replace(/\s+/g, " ").trim();
const cardText = (card) =>
  [card.name, card.description, ...card.notes.map((n) => n.text)].join("\n");
const mentions = (text, code) =>
  new RegExp(
    `(^|[^a-z0-9-])${plain(code).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9-])`,
  ).test(plain(text));

/**
 * EL VALIDADOR — devuelve qué falla y qué hacer, no un simple "no".
 * Comprueba hechos. No puede saber si la explicación es la mejor posible.
 */
function diagnosisErrors(input, world, opened, warned = new Set()) {
  const find = (ref) =>
    world.cards.find((c) => plain(c.ref) === plain(ref).trim());
  const errors = [];
  const cause = find(input.causaRef);
  if (!cause || !opened.has(cause.ref))
    return [
      `No has leído ${input.causaRef}. Usa ver_tarjeta antes de señalarla como causa.`,
    ];

  if (cause.meaning === "terminada")
    errors.push(
      `${cause.ref} ya está terminada: no puede ser lo que detiene el trabajo. Sigue otra pista.`,
    );
  // La explicación puede llegar al final y causaRef quedarse en el principio.
  const last = find(input.evidencias.at(-1)?.ref ?? cause.ref);
  if (last && last !== cause)
    errors.push(
      `Tu última evidencia es de ${last.ref}, pero causaRef es ${cause.ref}. La última evidencia debe ser de la causa raíz: corrige causaRef o el orden.`,
    );
  // Si la supuesta causa nombra otra tarjeta abierta, quizá la cadena no terminó.
  // Nombrarla no prueba que la espere: si ya la leyó, se le advierte una sola vez.
  const pending = world.cards.filter(
    (c) =>
      c.jira &&
      c.jira !== cause.jira &&
      c.meaning !== "terminada" &&
      !(opened.has(c.ref) && warned.has(cause.ref + c.ref)) &&
      mentions(cardText(cause), c.jira),
  );
  for (const c of pending) {
    errors.push(
      opened.has(c.ref)
        ? `${cause.ref} menciona ${c.jira} (${c.ref}), que sigue abierta. Si la está esperando, la causa está en ${c.ref} o más adelante; si no, vuelve a entregar.`
        : `${cause.ref} menciona ${c.jira} y no la has leído. Tu siguiente acción es ver_tarjeta con ref "${c.ref}".`,
    );
    if (opened.has(c.ref)) warned.add(cause.ref + c.ref);
  }

  // "Falta un contrato" es una afirmación que se puede comprobar: ¿hay otra tarjeta abierta
  // que trate justo de eso? El código la busca, porque un modelo pequeño no lo intenta.
  // Es una pista por parecido de palabras, no un hecho: se da una sola vez y mirando
  // solo los nombres. Con tarjetas reales, insistir alejaba al agente de la causa correcta.
  // Si la causa no tiene responsable ya es una raíz creíble ("nadie lo está haciendo"):
  // buscar por parecido de palabras solo la alejaría de ahí.
  const about =
    !cause.assignees.length || warned.has("falta" + cause.ref)
      ? []
      : rank(
          world.cards.filter((c) => c !== cause && c.meaning !== "terminada"),
          input.faltante,
          (c) => c.name,
        )
          .slice(0, 3)
          .filter((c) => !opened.has(c.ref));
  if (about.length) warned.add("falta" + cause.ref);
  if (about.length)
    errors.push(
      `Dices que falta "${input.faltante}" y hay tarjetas abiertas sobre eso: ${about.map((c) => `${c.ref} ${c.name}`).join("; ")}. Tu siguiente acción es ver_tarjeta con ref "${about[0].ref}".`,
    );

  for (const { ref, cita } of input.evidencias) {
    const card = find(ref);
    if (!card || !opened.has(card.ref))
      errors.push(`Citas ${ref}, pero no la has leído.`);
    else if (
      squash(cita).length < 8 ||
      !squash(cardText(card)).includes(squash(cita))
    )
      errors.push(
        `La cita "${cita.slice(0, 80)}" no aparece en ${card.ref}. Copia una frase literal de esa tarjeta.`,
      );
  }
  const hasNotes = world.cards.some(
    (c) => opened.has(c.ref) && (c.notes.length || c.description),
  );
  if (!input.evidencias.length && hasNotes)
    errors.push("Falta al menos una evidencia con su cita literal.");
  return errors;
}

/** Lo que ya se sabe con certeza no se le pregunta al modelo: se calcula. */
function causeFacts(card) {
  return [
    `Lleva ${card.stageDays} días en "${card.column}".`,
    card.assignees.length
      ? `Responsable: ${card.assignees.map((a) => a.name + (a.kind === "VIRTUAL" ? " (equipo externo virtual, sin carga de desarrollo)" : "")).join(", ")}.`
      : "No tiene responsable.",
    ...card.assignees
      .filter((a) => a.overdue)
      .map((a) => `El compromiso de ${a.name} venció el ${a.dueDate}.`),
  ];
}

const diagnoseCard = (cardRef, world) => async (run) => {
  const { tools: all, opened } = createBoardTools(world);
  // El diagnóstico sigue la cadena entre tarjetas: no necesita el listado de tableros.
  const { consultar_tableros: _, ...tools } = all;
  const warned = new Set();
  let diagnosis = null;

  const entregar_diagnostico = {
    description:
      "Valida y registra el diagnóstico final. Si algo no se sostiene devuelve los errores para corregirlos.",
    inputSchema: diagnosisSchema,
    execute: async (input) => {
      const errores = diagnosisErrors(input, world, opened, warned);
      if (errores.length)
        return {
          valido: false,
          errores,
          siguiente:
            "NO quedó registrado. Corrige con las herramientas y vuelve a entregarlo.",
        };
      diagnosis = input;
      return { valido: true };
    },
  };

  let messages = [
    {
      role: "user",
      content: `Hoy es ${world.today}. ¿Por qué está detenida la tarjeta ${cardRef}?`,
    },
  ];
  // Un modelo pequeño suele parar a mitad y preguntar "¿quieres que siga?".
  // Terminar no lo decide él: sin diagnóstico válido, el código lo devuelve al trabajo.
  for (let nudge = 0; nudge <= MAX_NUDGES && !diagnosis; nudge++) {
    const stepsLeft = MAX_STEPS - run.trace.length;
    if (stepsLeft < 1) break;
    if (nudge)
      messages.push({
        role: "user",
        content: notFinished([...opened].at(-1) ?? cardRef),
      });
    ({ messages } = await run.loop({
      system: INSTRUCTIONS,
      messages,
      tools: { ...tools, entregar_diagnostico },
      maxSteps: stepsLeft,
      done: () => diagnosis !== null,
    }));
  }

  // El camino recorrido sirve aunque no haya conclusión: son datos leídos, no texto del modelo.
  const path = [...opened].map((ref) => world.cards.find((c) => c.ref === ref));
  const cause = world.cards.find(
    (c) => plain(c.ref) === plain(diagnosis?.causaRef).trim(),
  );
  return diagnosis
    ? {
        diagnosis: {
          ...diagnosis,
          causa: cause,
          hechos: causeFacts(cause),
        },
        explanation: diagnosis.explicacion,
        path,
      }
    : {
        aiUsed: false,
        diagnosis: null,
        explanation: null,
        path,
        aiNote:
          "El agente no llegó a un diagnóstico válido. Revisa las tarjetas que consultó.",
      };
};

module.exports = {
  diagnoseCard,
  diagnosisErrors,
  causeFacts,
  INSTRUCTIONS,
  MAX_STEPS,
  MAX_NUDGES,
};
