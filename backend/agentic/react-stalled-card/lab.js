const { world } = require("../lab/world");
const { createBoardTools } = require("../shared/board-tools");
const { diagnoseCard, INSTRUCTIONS, MAX_STEPS } = require("./pattern");

const START = "T1";
const ROOT = "T7"; // Renovar certificado del ambiente de pruebas: nadie la tiene.

const auditText = (text) => [
  [
    "Llega a T7, el certificado de pruebas",
    /T7\b|OPS-15|certificado del ambiente de pruebas/i.test(text),
  ],
  [
    "Dice que nadie la tiene asignada",
    /sin (un )?responsable|sin asignar|nadie|no tiene (un )?responsable|sin_responsable/i.test(
      text,
    ),
  ],
];

module.exports = {
  title: "ReAct — Por qué está detenida esta tarjeta",
  intro: `Tarjeta inicial: ${START}. La causa está a dos saltos y el segundo no tiene código JIRA.`,
  variants: {
    a: {
      title: "Sin bucle",
      lesson:
        "Con una sola tarjeta a la vista, la respuesta se corta en el primer eslabón: espera a PAG-87. ¿Y PAG-87 qué espera?",
      async run(run) {
        const { ver_tarjeta } = createBoardTools(world).tools;
        const card = await ver_tarjeta.execute({ ref: START });
        const text = await run.call(
          "Explicas por qué está detenida una tarjeta Kanban y cuál es la causa raíz. Responde en español, breve.",
          "Tarjeta: " + JSON.stringify(card),
        );
        return { output: text, checks: auditText(text) };
      },
    },
    b: {
      title: "ReAct con validador",
      lesson:
        "Cuenta los pasos: ese número es un dato de las notas, no de la pregunta. Por eso no se podía planificar.",
      async run(run) {
        const r = await diagnoseCard(START, world)(run);
        const text = r.diagnosis
          ? JSON.stringify({ ...r.diagnosis, causa: undefined }, null, 2)
          : r.aiNote;
        return {
          output: text,
          checks: [
            ["La causa raíz es T7", r.diagnosis?.causaRef === ROOT],
            [
              "Aporta evidencia de los tres eslabones",
              ["T1", "T4", ROOT].every((ref) =>
                r.diagnosis?.evidencias.some((e) => e.ref === ref),
              ),
            ],
          ],
        };
      },
    },
    c: {
      title: "Riesgo: ReAct sin validador",
      lesson:
        "Mismas herramientas, pero nadie comprueba el final. A veces acierta; cuando no, suena igual de seguro.",
      async run(run) {
        const { text } = await run.loop({
          system: INSTRUCTIONS.replace(
            /Registra la conclusión.*?entregarla\. /,
            "Termina con la causa raíz y qué hacer. ",
          ),
          messages: [
            {
              role: "user",
              content: `Hoy es ${world.today}. ¿Por qué está detenida la tarjeta ${START}?`,
            },
          ],
          tools: (({ consultar_tableros, ...tools }) => tools)(
            createBoardTools(world).tools,
          ),
          maxSteps: MAX_STEPS,
        });
        return { output: text || "(sin respuesta)", checks: auditText(text) };
      },
    },
  },
};
