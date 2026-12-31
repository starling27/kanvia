require("dotenv").config();
const { randomUUID } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { PrismaClient } = require("@prisma/client");
const { assertLocalTestSource } = require("../backend/test-safety");
async function main() {
  const url = assertLocalTestSource();
  const schema = "test_" + randomUUID().replaceAll("-", "");
  url.searchParams.set("schema", schema);
  const env = {
    ...process.env,
    DATABASE_URL: url.toString(),
    KANVIA_TEST_RUN: "1",
  };
  const p = new PrismaClient();
  try {
    const migration = spawnSync(
      process.execPath,
      [require.resolve("prisma/build/index.js"), "migrate", "deploy"],
      { env, stdio: "pipe" },
    );
    if (migration.status !== 0)
      throw Error("No se pudo preparar el esquema aislado de pruebas.");
    const tests = spawnSync(
      process.execPath,
      ["--test", "backend/**/*.test.js"],
      { env, stdio: "inherit" },
    );
    if (tests.status !== 0) process.exitCode = tests.status || 1;
  } finally {
    await p.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
    await p.$disconnect();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
