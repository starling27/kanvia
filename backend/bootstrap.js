const argon2 = require("argon2");
module.exports = async (prisma) => {
  const password = process.env.INITIAL_ADMIN_PASSWORD;
  if (!password) return;
  if (password.length < 12 || password.length > 256)
    throw Error("INITIAL_ADMIN_PASSWORD debe tener entre 12 y 256 caracteres");
  const user = await prisma.user.findUnique({ where: { id: "initial-admin" } });
  if (user && !user.passwordHash)
    await prisma.user.updateMany({
      where: { id: user.id, passwordHash: null },
      data: {
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
        active: true,
        mustChangePassword: true,
      },
    });
};
