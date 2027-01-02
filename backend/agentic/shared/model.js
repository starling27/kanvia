// Proveedor y modelo según la configuración de Administración. Las claves solo viven en el servidor.
const providers = {
  groq: { env: "GROQ_API_KEY", module: "@ai-sdk/groq", name: "groq" },
  openai: { env: "OPENAI_API_KEY", module: "@ai-sdk/openai", name: "openai" },
  google: {
    env: "GOOGLE_GENERATIVE_AI_API_KEY",
    module: "@ai-sdk/google",
    name: "google",
  },
  // Modelo local: no usa clave, solo la dirección donde escucha Ollama.
  ollama: {
    env: "OLLAMA_BASE_URL",
    module: "ollama-ai-provider-v2",
    name: "createOllama",
  },
};

function ollamaBaseURL() {
  const base =
    process.env.OLLAMA_BASE_URL ||
    (process.env.NODE_ENV !== "production" ? "http://127.0.0.1:11434/api" : "");
  try {
    const url = new URL(base);
    if (!["http:", "https:"].includes(url.protocol) || url.search || url.hash)
      return null;
    if (url.pathname === "/") url.pathname = "/api";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function isConfigured(budget) {
  if (budget.provider === "ollama")
    return !!(budget.enabled && budget.model && ollamaBaseURL());
  const provider = providers[budget.provider];
  return !!(
    budget.enabled &&
    budget.model &&
    provider &&
    process.env[provider.env]
  );
}

async function createModel(budget) {
  if (budget.provider === "ollama") {
    const baseURL = ollamaBaseURL();
    if (!baseURL)
      throw new Error("Configure OLLAMA_BASE_URL en este servidor.");
    const { createOllama } = await import("ollama-ai-provider-v2");
    return createOllama({ baseURL })(budget.model);
  }
  const provider = providers[budget.provider];
  const client = (await import(provider.module))[provider.name];
  return budget.provider === "openai"
    ? client.chat(budget.model)
    : client(budget.model);
}

function modelTimeout(budget, defaultMs) {
  if (budget.provider !== "ollama") return defaultMs;
  const configured = Number(process.env.OLLAMA_TIMEOUT_MS || 120000);
  return Number.isInteger(configured) &&
    configured >= 1000 &&
    configured <= 300000
    ? configured
    : 120000;
}

module.exports = { providers, isConfigured, createModel, modelTimeout };
