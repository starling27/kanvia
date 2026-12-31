const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { databaseCommand, remoteOption } = require("./remote.cjs");
const tables = [
  "User",
  "Person",
  "Client",
  "Speciality",
  "Board",
  "Column",
  "Lane",
  "Card",
  "CardClient",
  "Assignment",
  "CardEvent",
  "Alert",
  "Installation",
  "AiBudget",
  "ImportRecord",
  "_prisma_migrations",
];
try {
  const remote = remoteOption(process.argv.slice(2));
  const database = process.env.KANVIA_RESTORE_DATABASE || "kanvia";
  if (!/^[a-z][a-z0-9_]*$/.test(database))
    throw Error("Nombre de base inválido.");
  const inventory = {};
  for (const table of tables) {
    const sql = `SET timezone='UTC'; COPY (SELECT row_to_json(t)::text FROM public."${table}" t ORDER BY row_to_json(t)::text COLLATE "C") TO STDOUT;`;
    const command = databaseCommand(
      [
        "psql",
        "-X",
        "-q",
        "-U",
        "kanvia",
        "-d",
        database,
        "-v",
        "ON_ERROR_STOP=1",
        "-c",
        sql,
      ],
      remote,
    );
    const result = spawnSync(command.command, command.args, {
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 256 * 1024 * 1024,
    });
    if (result.status !== 0)
      throw Error("No se pudo verificar la tabla " + table);
    inventory[table] = {
      rows: result.stdout.length
        ? result.stdout.toString("utf8").trimEnd().split("\n").length
        : 0,
      sha256: createHash("sha256").update(result.stdout).digest("hex"),
    };
  }
  const flag = process.argv.indexOf("--compare");
  if (flag !== -1) {
    const expected = JSON.parse(
      fs.readFileSync(process.argv[flag + 1], "utf8"),
    );
    const differing = tables.filter(
      (table) =>
        JSON.stringify(inventory[table]) !== JSON.stringify(expected[table]),
    );
    if (differing.length)
      throw Error("Diferencias de datos en: " + differing.join(", "));
    console.log(
      "Inventario verificado: recuentos y huellas de todas las tablas de negocio coinciden.",
    );
  } else console.log(JSON.stringify(inventory, null, 2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
