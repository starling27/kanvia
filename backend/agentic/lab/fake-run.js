// Modelo de mentira para las pruebas: responde el guion que se le da, sin red ni cupo real.
// El bucle, las herramientas y la validación son los de verdad.
const { createRun } = require("../shared/run");

const callTool = (toolName, input) => ({ toolName, input });

async function fakeRun(script, quota = 50) {
  const { generateText } = await import("ai");
  const { MockLanguageModelV4 } = await import("ai/test");
  let turn = 0;
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      const step = script[turn++];
      if (step === undefined) throw new Error("El guion se quedó sin pasos");
      const calls = typeof step === "string" ? [] : [step].flat();
      return {
        content: calls.length
          ? calls.map((c, i) => ({
              type: "tool-call",
              toolCallId: `${turn}-${i}`,
              toolName: c.toolName,
              input: JSON.stringify(c.input),
            }))
          : [{ type: "text", text: step }],
        finishReason: {
          unified: calls.length ? "tool-calls" : "stop",
          raw: undefined,
        },
        usage: {
          inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 5, text: 5, reasoning: 0 },
        },
        warnings: [],
      };
    },
  });
  let spent = 0;
  return createRun({
    model,
    maxOutputTokens: 100,
    reserve: async () => spent++ < quota,
    generate: generateText,
    timeoutMs: 5000,
  });
}

module.exports = { fakeRun, callTool };
