const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  assertLocalTestSource,
  assertIsolatedTestDatabase,
} = require("./test-safety");
test("bloquea pruebas contra nube, esquema público y túnel operativo", () => {
  const prior = {
    DATABASE_URL: process.env.DATABASE_URL,
    KANVIA_ENV: process.env.KANVIA_ENV,
    KANVIA_TEST_RUN: process.env.KANVIA_TEST_RUN,
  };
  try {
    delete process.env.KANVIA_ENV;
    assert.throws(() =>
      assertLocalTestSource("postgresql://u:p@remote.example/db"),
    );
    process.env.DATABASE_URL =
      "postgresql://u:p@localhost:54329/db?schema=public";
    assert.throws(assertIsolatedTestDatabase);
    process.env.KANVIA_ENV = "operational";
    assert.throws(() =>
      assertLocalTestSource("postgresql://u:p@127.0.0.1:15432/db"),
    );
  } finally {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
