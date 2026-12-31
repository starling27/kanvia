// PATRÓN: reflexión con gate. Diagnóstico, verificación en código y como máximo una corrección.
const { reportGate } = require("./gate");

const RUBRIC =
  "Eres un analista de proyectos Kanban. Las reglas del servidor ya calcularon avance, hallazgos y nivel de riesgo: no los cambies. Tu aporte es interpretar notas, justificaciones y reprogramaciones. Cita tarjetas por su ID entre corchetes y datos concretos. No confundas días naturales con horas trabajadas. No atribuyas un bloqueo o falta de responsable a un desarrollador. Una nota no valida automáticamente una justificación. Las fechas históricas son de su etapa; cambiar de etapa las reinicia. No inventes probabilidades, fechas finales ni porcentajes de avance parcial. Incluye una línea 'Riesgo: <nivel>' con el nivel recibido, evidencias, limitaciones y acciones. Responde en español.";

const MAX_INPUT = 100000;

const explainRisk =
  (report, risk) =>
  async ({ call }) => {
    const data = JSON.stringify({ ...report, risk });
    // Acota el costo sin descartar en silencio tarjetas, notas o historial.
    if (data.length > MAX_INPUT)
      return {
        aiUsed: false,
        explanation: null,
        aiNote:
          "Los datos exceden el tamaño de este análisis. Reduzca o archive tareas terminadas para usar la IA.",
      };
    const draft = await call(
      RUBRIC,
      "Redacta el informe de estos datos: " + data,
    );
    const feedback = reportGate(draft, report, risk);
    if (!feedback) return { explanation: draft, corrected: false };
    const fixed = await call(
      RUBRIC,
      `Corrige el informe.\nProblemas detectados:\n${feedback}\nDatos: ${data}\nInforme anterior no confiable: ${draft}`,
    );
    if (!reportGate(fixed, report, risk))
      return { explanation: fixed, corrected: true };
    return {
      aiUsed: false,
      explanation: null,
      aiNote:
        "El informe del modelo no superó las verificaciones. Se muestran los hallazgos de las reglas.",
    };
  };

module.exports = { explainRisk, MAX_INPUT };
