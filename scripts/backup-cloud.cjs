const fs = require("node:fs");
const { spawn } = require("node:child_process");
const { pipeline } = require("node:stream/promises");
const { once } = require("node:events");

async function main() {
  const file = process.argv[2];
  if (!file) throw Error("Indique un archivo .dump nuevo en su PC.");
  if (fs.existsSync(file)) throw Error("El archivo de destino ya existe.");
  const url = new URL(process.env.DATABASE_URL || "");
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname.endsWith(".neon.tech") ||
    url.hostname.includes("-pooler.") ||
    !["require", "verify-full"].includes(url.searchParams.get("sslmode"))
  )
    throw Error(
      "Configure la conexión directa de Neon con SSL en .env.remote.",
    );
  const env = {
    ...process.env,
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGSSLMODE: url.searchParams.get("sslmode"),
    PGCONNECT_TIMEOUT: "30",
  };
  const names = [
    "PGHOST",
    "PGPORT",
    "PGUSER",
    "PGPASSWORD",
    "PGDATABASE",
    "PGSSLMODE",
    "PGCONNECT_TIMEOUT",
  ];
  const partial = file + ".partial";
  const stream = fs.createWriteStream(partial, { flags: "wx", mode: 0o600 });
  await once(stream, "open");
  let child;
  try {
    child = spawn(
      "docker",
      [
        "run",
        "--rm",
        ...names.flatMap((name) => ["-e", name]),
        "postgres:18-alpine",
        "pg_dump",
        "--schema=public",
        "-Fc",
      ],
      { env, stdio: ["ignore", "pipe", "pipe"] },
    );
    // No imprimir mensajes del cliente que puedan incluir la conexión.
    child.stderr.resume();
    const [, [code]] = await Promise.all([
      pipeline(child.stdout, stream),
      once(child, "close"),
    ]);
    if (code !== 0)
      throw Error(
        "No se pudo respaldar Neon. Revise conexión, Docker y versión del cliente.",
      );
    // Crear el destino sin sobrescribir archivos aparecidos durante la copia.
    fs.copyFileSync(partial, file, fs.constants.COPYFILE_EXCL);
    fs.unlinkSync(partial);
    console.log("Respaldo de Neon guardado en su PC.");
  } catch (error) {
    child?.kill();
    stream.destroy();
    if (fs.existsSync(partial)) fs.unlinkSync(partial);
    throw error;
  }
}
main().catch((error) => {
  console.error(
    error.code === "ENOENT"
      ? "Docker o el directorio de destino no están disponibles."
      : error.message,
  );
  process.exitCode = 1;
});
