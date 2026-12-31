const fs = require("node:fs");
const net = require("node:net");
async function main() {
  const [domain, ip, tokenFile] = process.argv.slice(2);
  if (
    !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(domain || "") ||
    !net.isIPv4(ip || "") ||
    !tokenFile
  )
    throw Error(
      "Uso: node scripts/duckdns.cjs subdominio IP_PUBLICA archivo-token",
    );
  const token = fs.readFileSync(tokenFile, "utf8").trim();
  if (!/^[a-zA-Z0-9-]+$/.test(token)) throw Error("Token DuckDNS inválido.");
  const url = new URL("https://www.duckdns.org/update");
  url.search = new URLSearchParams({ domains: domain, token, ip }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok || (await response.text()).trim() !== "OK")
    throw Error("DuckDNS no confirmó la actualización.");
  console.log(
    `DNS actualizado: ${domain}.duckdns.org → ${ip}. Verifique propagación antes de iniciar Caddy.`,
  );
}
main().catch(() => {
  console.error(
    "No se completó la actualización DuckDNS. Revise nombre, IP y archivo de token; no publique el secreto.",
  );
  process.exitCode = 1;
});
