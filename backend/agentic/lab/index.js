/**
 * LABORATORIO — ejecuta los patrones en la terminal, sin base de datos ni servidor.
 *
 *   npm run lab                    lista los patrones
 *   npm run lab tool-use           ejecuta las tres variantes y las compara
 *   npm run lab react b            ejecuta solo una variante
 *
 * El modelo sale de LAB_MODEL ("proveedor:modelo"). Por defecto, Ollama local.
 * El código del patrón es el mismo que usa la aplicación: si lo cambias aquí, cambia allá.
 */
require("dotenv").config({ quiet: true });
const { createModel, providers } = require("../shared/model");
const { createRun } = require("../shared/run");
const { blue, green, yellow, red, purple } = require("./colors");

const LAB_MODEL = process.env.LAB_MODEL || "ollama:gemma4:e2b";
const MAX_OUTPUT_TOKENS = 3000;
const TIMEOUT_MS = 300000;

const labs = {
  "tool-use": () => require("../tool-use-board-question/lab"),
  react: () => require("../react-stalled-card/lab"),
};

function printStep({ step, tokens, ms, tools = [], text }) {
  console.log(
    `\n  ┌─ ${yellow("paso " + step)} · ${purple((tokens ?? "?") + " tokens")} · ${ms} ms`,
  );
  for (const t of tools) {
    console.log(`  │  ${yellow("PIDE")}    → ${blue(t.name)}(${t.input})`);
    console.log(`  │  ${green("OBSERVA")} ← ${t.output.slice(0, 260)}`);
  }
  if (text) console.log(`  │  ${purple("TEXTO")}   → ${text.slice(0, 300)}`);
  console.log("  └─");
}

async function main() {
  const [name, only] = process.argv.slice(2);
  if (!labs[name]) {
    console.log("Uso: npm run lab <patrón> [variante]\n");
    for (const [key, load] of Object.entries(labs)) {
      const lab = load();
      console.log(`${blue(key)} — ${lab.title}`);
      for (const [id, v] of Object.entries(lab.variants))
        console.log(`   ${id}) ${v.title}`);
    }
    process.exitCode = name ? 1 : 0;
    return;
  }
  const lab = labs[name]();
  if (only && !lab.variants[only])
    throw new Error(
      `Variante "${only}" no existe: ${Object.keys(lab.variants).join(", ")}`,
    );

  const [provider, ...rest] = LAB_MODEL.split(":");
  if (!providers[provider] || !rest.length)
    throw new Error(
      `LAB_MODEL debe ser proveedor:modelo (${Object.keys(providers).join(", ")})`,
    );
  const model = await createModel({ provider, model: rest.join(":") });
  const { generateText } = await import("ai");
  console.log(`${lab.title}\nModelo: ${LAB_MODEL}\n${lab.intro}`);

  const table = {};
  for (const [id, variant] of Object.entries(lab.variants)) {
    if (only && only !== id) continue;
    console.log(blue(`\n═══ ${id.toUpperCase()}) ${variant.title} ═══`));
    const run = createRun({
      model,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      reserve: async () => true,
      generate: generateText,
      timeoutMs: TIMEOUT_MS,
      onStep: printStep,
    });
    const { output, checks } = await variant.run(run);
    console.log("\n" + green(output));
    for (const [label, ok] of checks)
      console.log(`  ${ok ? green("✓") : red("✗")} ${label}`);
    console.log(yellow(`\n  ${variant.lesson}`));
    table[`${id}) ${variant.title}`] = {
      pasos: run.trace.length,
      tokens: run.trace.reduce((n, s) => n + (s.tokens || 0), 0),
      aciertos: `${checks.filter(([, ok]) => ok).length}/${checks.length}`,
    };
  }
  console.log(blue("\n═══ COMPARATIVA ═══"));
  console.table(table);
}

main().catch((error) => {
  console.error(red("\n" + error.message));
  if (
    /ECONNREFUSED|fetch failed|Cannot connect/i.test(
      error.message + error.cause,
    )
  )
    console.error("¿Está corriendo Ollama? Prueba: ollama serve");
  process.exitCode = 1;
});
