const fs = require("node:fs");
const { spawn } = require("node:child_process");
const { pipeline } = require("node:stream/promises");
const { once } = require("node:events");
const { databaseCommand, remoteOption } = require("./remote.cjs");
async function main() {
  const file = process.argv[2];
  if (!file) throw Error("Indique el archivo de destino fuera del servidor.");
  if (fs.existsSync(file)) throw Error("El archivo de destino ya existe.");
  const partial = file + ".partial";
  const remote = remoteOption(process.argv.slice(3));
  const stream = fs.createWriteStream(partial, { flags: "wx", mode: 0o600 });
  await once(stream, "open");
  try {
    const command = databaseCommand(
      ["pg_dump", "--schema=public", "-U", "kanvia", "-d", "kanvia", "-Fc"],
      remote,
    );
    const child = spawn(command.command, command.args, {
      stdio: ["ignore", "pipe", "inherit"],
    });
    const [, [code]] = await Promise.all([
      pipeline(child.stdout, stream),
      once(child, "close"),
    ]);
    if (code !== 0) throw Error("El respaldo no pudo completarse.");
    fs.renameSync(partial, file);
    console.log("Respaldo completado.");
  } catch (e) {
    stream.destroy();
    if (fs.existsSync(partial)) fs.unlinkSync(partial);
    throw e;
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
