require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const argon2 = require("argon2"),
  fs = require("fs");
async function main() {
  const file = process.env.KANVIA_ADMIN_PASSWORD_FILE;
  if (!file) throw Error("Indique KANVIA_ADMIN_PASSWORD_FILE");
  const password = fs.readFileSync(file, "utf8").trimEnd();
  if (password.length < 12 || password.length > 256)
    throw Error("Contraseña fuera de los límites");
  const p = new PrismaClient();
  try {
    await p.$transaction([
      p.user.update({
        where: { id: "initial-admin" },
        data: {
          passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
          active: true,
          mustChangePassword: true,
        },
      }),
      p.session.deleteMany({ where: { userId: "initial-admin" } }),
    ]);
    console.log(
      "Contraseña restablecida. Las sesiones anteriores quedaron invalidadas.",
    );
  } finally {
    await p.$disconnect();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
