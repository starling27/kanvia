// Proveedor y modelo según la configuración de Administración. Las claves solo viven en el servidor.
const providers = {
  openai: { env: "OPENAI_API_KEY", module: "@ai-sdk/openai", name: "openai" },
  google: {
    env: "GOOGLE_GENERATIVE_AI_API_KEY",
    module: "@ai-sdk/google",
    name: "google",
  },
};

function isConfigured(budget) {
  const provider = providers[budget.provider];
  return !!(
    budget.enabled &&
    budget.model &&
    provider &&
    process.env[provider.env]
  );
}

async function createModel(budget) {
  const provider = providers[budget.provider];
  const client = (await import(provider.module))[provider.name];
  return budget.provider === "openai"
    ? client.chat(budget.model)
    : client(budget.model);
}

module.exports = { isConfigured, createModel };
