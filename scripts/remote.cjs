const fs = require("node:fs");
const path = require("node:path");
function remoteConfig(file) {
  const config = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!/^[a-z_][a-z0-9_-]*@[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(config.host || ""))
    throw Error("Host SSH inválido: use usuario@host.");
  if (
    !/^\/[A-Za-z0-9_./-]+$/.test(config.remoteDir || "") ||
    config.remoteDir.split("/").includes("..")
  )
    throw Error("Directorio remoto inválido.");
  config.identityFile = path.resolve(config.identityFile || "");
  if (!fs.statSync(config.identityFile).isFile())
    throw Error("Clave SSH no disponible.");
  config.localPort = Number(config.localPort || 15432);
  if (
    !Number.isInteger(config.localPort) ||
    config.localPort < 1024 ||
    config.localPort > 65535
  )
    throw Error("Puerto local inválido.");
  return config;
}
function sshArgs(config) {
  return [
    "-o",
    "BatchMode=yes",
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    "ConnectTimeout=15",
    "-i",
    config.identityFile,
  ];
}
function databaseCommand(args, remote) {
  if (!remote) {
    const compose = ["compose"];
    if (process.env.KANVIA_COMPOSE_ENV)
      compose.push("--env-file", process.env.KANVIA_COMPOSE_ENV);
    if (process.env.KANVIA_COMPOSE_FILE)
      compose.push("-f", process.env.KANVIA_COMPOSE_FILE);
    if (process.env.KANVIA_COMPOSE_PROJECT)
      compose.push("-p", process.env.KANVIA_COMPOSE_PROJECT);
    return {
      command: "docker",
      args: [...compose, "exec", "-T", "database", ...args],
    };
  }
  // Solo se construye el comando remoto con argumentos citados, nunca secretos.
  const quote = (text) => "'" + String(text).replaceAll("'", "'\\''") + "'";
  const command =
    "cd " +
    quote(remote.remoteDir) +
    " && docker compose --env-file .env.oracle -f compose.oracle.yml exec -T database " +
    args.map(quote).join(" ");
  return { command: "ssh", args: [...sshArgs(remote), remote.host, command] };
}
function remoteOption(argv) {
  const index = argv.indexOf("--remote");
  if (index === -1) return null;
  if (!argv[index + 1]) throw Error("Indique el archivo de configuración SSH.");
  return remoteConfig(argv[index + 1]);
}
module.exports = { remoteConfig, sshArgs, databaseCommand, remoteOption };
