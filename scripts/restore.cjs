const fs = require("node:fs");
const { spawn, spawnSync } = require("node:child_process");
const { pipeline } = require("node:stream/promises");
const { once } = require("node:events");
const { databaseCommand, remoteOption } = require("./remote.cjs");
async function main() {
  const file = process.argv[2];
  if (!file || !fs.statSync(file).isFile())
    throw Error("Indique una copia .dump existente.");
  const remote = remoteOption(process.argv.slice(3));
  const database = process.env.KANVIA_RESTORE_DATABASE || "kanvia";
  if (!/^[a-z][a-z0-9_]*$/.test(database))
    throw Error("Nombre de base inválido.");
  const cmd = (args) => databaseCommand(args, remote);
  const check = cmd([
    "psql",
    "-X",
    "-U",
    "kanvia",
    "-d",
    database,
    "-At",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f');",
  ]);
  const result = spawnSync(check.command, check.args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0)
    throw Error("No se pudo comprobar la base de destino.");
  if (result.stdout.trim() !== "0")
    throw Error(
      "Restauración rechazada: la base de destino debe estar vacía. No se eliminaron datos.",
    );
  // pg_dump --schema=public incluye CREATE SCHEMA; los volcados antiguos
  // pueden omitirlo. Inspeccionar el índice antes de tocar el destino vacío.
  const list = cmd(["pg_restore", "--list"]);
  const inspector = spawn(list.command, list.args, {
    stdio: ["pipe", "pipe", "inherit"],
  });
  let toc = "";
  inspector.stdout.setEncoding("utf8");
  inspector.stdout.on("data", (chunk) => {
    toc += chunk;
  });
  const [, [listCode]] = await Promise.all([
    pipeline(fs.createReadStream(file), inspector.stdin),
    once(inspector, "close"),
  ]);
  if (listCode !== 0)
    throw Error("El archivo no es un volcado PostgreSQL válido.");
  if (/^\d+; \d+ \d+ SCHEMA - public /m.test(toc)) {
    const emptySchema = cmd([
      "psql",
      "-X",
      "-U",
      "kanvia",
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      "DROP SCHEMA IF EXISTS public;",
    ]);
    // Sin CASCADE: un objeto creado concurrentemente hace que falle, no se borra.
    if (
      spawnSync(emptySchema.command, emptySchema.args, {
        stdio: ["ignore", "ignore", "inherit"],
      }).status !== 0
    )
      throw Error(
        "No se pudo preparar el esquema vacío. No se forzó la eliminación de objetos.",
      );
  }
  const restore = cmd([
    "pg_restore",
    "--exit-on-error",
    "--single-transaction",
    "--no-owner",
    "--no-privileges",
    "-U",
    "kanvia",
    "-d",
    database,
  ]);
  const child = spawn(restore.command, restore.args, {
    stdio: ["pipe", "inherit", "inherit"],
  });
  const [, [code]] = await Promise.all([
    pipeline(fs.createReadStream(file), child.stdin),
    once(child, "close"),
  ]);
  if (code !== 0)
    throw Error(
      "No se completó la restauración. Revise el destino antes de reintentar.",
    );
  const revoke = cmd([
    "psql",
    "-X",
    "-U",
    "kanvia",
    "-d",
    database,
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    'BEGIN; DELETE FROM "Session"; UPDATE "ApiToken" SET "revokedAt"=now() WHERE "revokedAt" IS NULL; COMMIT;',
  ]);
  if (
    spawnSync(revoke.command, revoke.args, {
      stdio: ["ignore", "ignore", "inherit"],
    }).status !== 0
  )
    throw Error(
      "La copia fue restaurada, pero faltó invalidar sesiones y tokens. Complete este paso antes de publicar.",
    );
  console.log(
    "Restauración completada. Usuarios e historial conservados; sesiones y tokens invalidados. Vuelva a ingresar y emita un nuevo token MCP.",
  );
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
