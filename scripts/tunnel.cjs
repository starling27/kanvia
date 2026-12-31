const { spawn } = require("node:child_process");
const { remoteConfig, sshArgs } = require("./remote.cjs");
try {
  if (!process.argv[2]) throw Error("Indique .secrets/oracle.json.");
  const config = remoteConfig(process.argv[2]);
  const child = spawn(
    "ssh",
    [
      ...sshArgs(config),
      "-o",
      "ExitOnForwardFailure=yes",
      "-o",
      "ServerAliveInterval=30",
      "-o",
      "ServerAliveCountMax=3",
      "-N",
      "-L",
      `127.0.0.1:${config.localPort}:127.0.0.1:5432`,
      config.host,
    ],
    { stdio: "inherit" },
  );
  console.log(
    `Túnel SSH solicitado en 127.0.0.1:${config.localPort}. Mantenga esta terminal abierta; la conexión se valida al iniciar Kanvia.`,
  );
  child.on("error", () => {
    console.error("No se pudo iniciar SSH.");
    process.exitCode = 1;
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
  process.on("SIGINT", () => child.kill("SIGINT"));
  process.on("SIGTERM", () => child.kill("SIGTERM"));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
