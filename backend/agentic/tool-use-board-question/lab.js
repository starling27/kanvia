const { world } = require("../lab/world");
const { askBoard } = require("./pattern");

const QUESTION =
  "¿Qué tarjetas tiene vencidas Carmen y cuántas horas tiene pendientes en total?";

const show = (r) => r.explanation || r.aiNote;

// La respuesta correcta se conoce porque el mundo es fijo: T2 y T5; 12 + 10 + 3 = 25 horas.
const audit = (text) => [
  ["Menciona T2 (Reporte mensual)", /T2\b|reporte mensual/i.test(text)],
  ["Menciona T5 (Textos legales)", /T5\b|textos legales/i.test(text)],
  [
    "No culpa a Carmen de T3, que venció para Luis",
    !/T3\b|alertas de fraude/i.test(text),
  ],
  ["Dice 25 horas", /\b25\b/.test(text)],
];

module.exports = {
  title: "Tool use — Pregúntale al tablero",
  intro: `Pregunta: ${QUESTION}`,
  variants: {
    a: {
      title: "Sin herramientas",
      lesson:
        "El modelo no conoce tu tablero. Lo mejor que puede hacer es admitirlo; lo peor, inventar.",
      async run(run) {
        const text = await run.call(
          "Respondes preguntas sobre tableros Kanban. Responde en español, breve.",
          QUESTION,
        );
        return { output: text, checks: audit(text) };
      },
    },
    b: {
      title: "Con herramientas",
      lesson:
        "El modelo eligió los filtros; el código contó. Mira en la traza los argumentos que escribió.",
      async run(run) {
        const text = show(await askBoard(QUESTION, world)(run));
        return { output: text, checks: audit(text) };
      },
    },
    c: {
      title: "Riesgo: herramienta con errores mudos",
      lesson:
        "Misma pregunta, pero ante un nombre inexistente o filtros imposibles la herramienta devuelve 0 sin avisar. " +
        "Un error mudo se lee como un dato. No falla siempre: ejecútala varias veces y mira los filtros.",
      async run(run) {
        const text = show(
          await askBoard(QUESTION, world, { actionableErrors: false })(run),
        );
        return { output: text, checks: audit(text) };
      },
    },
  },
};
