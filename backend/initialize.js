require("dotenv").config();
const fs = require("node:fs");
const argon2 = require("argon2");
const { PrismaClient } = require("@prisma/client");

async function main() {
  const secretPath = process.env.KANVIA_ADMIN_PASSWORD_FILE;
  if (!secretPath) throw new Error("Indique KANVIA_ADMIN_PASSWORD_FILE");
  const password = fs.readFileSync(secretPath, "utf8").replace(/\r?\n$/, "");
  if (password.length < 12 || password.length > 256)
    throw new Error("La contraseña debe tener entre 12 y 256 caracteres");
  const prisma = new PrismaClient();
  try {
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const result = await prisma.user.updateMany({
      where: { id: "initial-admin", passwordHash: null, active: false },
      data: { passwordHash, active: true, mustChangePassword: true },
    });
    if (result.count !== 1)
      throw new Error("La cuenta inicial ya fue activada o no existe");
    console.log("Cuenta inicial activada");
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
