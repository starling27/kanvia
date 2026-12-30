require('fs').mkdirSync('work', {recursive:true});
const { spawnSync } = require("child_process"),
  fs = require("fs"),
  path = require("path");
const { randomUUID } = require("crypto");
require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const docker =
  process.platform === "win32"
    ? "C:/Program Files/Docker/Docker/resources/bin/docker.exe"
    : "docker";
const database = "verify_" + randomUUID().replaceAll("-", "");
const file = path.resolve("work/kanvia-backup-check.dump");
function run(args, options = {}) {
  const r = spawnSync(docker, ["compose", "exec", "-T", "database", ...args], {
    ...options,
    env: process.env,
  });
  if (r.status !== 0) throw Error(r.stderr?.toString() || "Falló Docker");
  return r;
}
async function main() {
  const fd = fs.openSync(file, "w", 0o600);
  try {
    run(["pg_dump", "-U", "kanvia", "-d", "kanvia", "-Fc"], {
      stdio: ["ignore", fd, "pipe"],
    });
  } finally {
    fs.closeSync(fd);
  }
  run(["createdb", "-U", "kanvia", database]);
  try {
    run(
      [
        "pg_restore",
        "--exit-on-error",
        "--single-transaction",
        "--no-owner",
        "-U",
        "kanvia",
        "-d",
        database,
      ],
      { input: fs.readFileSync(file) },
    );
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = "/" + database;
    const db = new PrismaClient({
      datasources: { db: { url: url.toString() } },
    });
    try {
      const users = await db.user.findMany({
        select: { username: true, role: true },
      });
      if (users.length !== 2) throw Error("Cantidad de cuentas inesperada");
      console.log(
        "Respaldo binario y restauración PostgreSQL verificados:",
        users.length,
        "cuentas",
      );
    } finally {
      await db.$disconnect();
    }
  } finally {
    run(["dropdb", "-U", "kanvia", database]);
    fs.unlinkSync(file);
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
