require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
p.$transaction([
  p.session.deleteMany(),
  p.apiToken.updateMany({
    where: { revokedAt: null },
    data: { revokedAt: new Date() },
  }),
])
  .then(() => console.log("Sesiones y tokens invalidados"))
  .finally(() => p.$disconnect());
