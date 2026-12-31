function assertLocalTestSource(url = process.env.DATABASE_URL) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw Error("Configure la base local de pruebas.");
  }
  if (
    process.env.KANVIA_ENV === "operational" ||
    !["localhost", "127.0.0.1", "[::1]", "database"].includes(
      parsed.hostname,
    ) ||
    (parsed.hostname !== "database" && parsed.port !== "54329")
  )
    throw Error(
      "Pruebas bloqueadas: use PostgreSQL local de desarrollo en 54329, nunca la base operativa o un túnel a ella.",
    );
  return parsed;
}
function assertIsolatedTestDatabase() {
  const parsed = assertLocalTestSource();
  if (
    !/^test_[a-f0-9]{32}$/.test(parsed.searchParams.get("schema") || "") ||
    process.env.KANVIA_TEST_RUN !== "1"
  )
    throw Error(
      "Pruebas API bloqueadas: ejecute npm run test:api para crear un esquema desechable.",
    );
}
module.exports = { assertLocalTestSource, assertIsolatedTestDatabase };
