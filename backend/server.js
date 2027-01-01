require("dotenv").config();
const express = require("express");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const argon2 = require("argon2");
const { PrismaClient } = require("@prisma/client");
const {
  authentication,
  digest,
  randomToken,
  cookieOptions,
  verifyPassword,
} = require("./auth");

const prisma = new PrismaClient({
  transactionOptions: { maxWait: 15000, timeout: 15000 },
});
const app = express();
app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", "data:"],
      },
    },
  }),
);
app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);
app.use(express.json({ limit: "128kb" }));
app.use(cookieParser());
app.get("/live", (req, res) => res.json({ status: "ok" }));
app.get(["/health", "/ready"], async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok" });
  } catch {
    res.status(503).json({ status: "unavailable" });
  }
});

// Browser requests must originate from the configured application origin.
app.use("/api", (req, res, next) => {
  if (
    ["GET", "HEAD", "OPTIONS"].includes(req.method) ||
    req.get("authorization")
  )
    return next();
  const origin = req.get("origin");
  if (!origin || origin !== process.env.APP_ORIGIN)
    return res.status(403).json({ error: "Origen no autorizado" });
  next();
});

app.post(
  "/api/auth/login",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (req, res) => {
      const resetAt =
        req.rateLimit?.resetTime?.getTime() || Date.now() + 900000;
      const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
      res
        .set("Retry-After", String(retryAfter))
        .status(429)
        .json({
          error: `Se alcanzó el límite de intentos fallidos. Inténtalo de nuevo en ${Math.ceil(retryAfter / 60)} minutos.`,
          retryAfter,
        });
    },
  }),
  async (req, res, next) => {
    try {
      const user = await prisma.user.findUnique({
        where: { username: String(req.body.username || "").toLowerCase() },
      });
      if (!(await verifyPassword(user, req.body.password)))
        return res.status(401).json({ error: "Credenciales incorrectas" });
      const token = randomToken();
      const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
      await prisma.session.create({
        data: { tokenHash: digest(token), userId: user.id, expiresAt },
      });
      res.cookie("kanvia_session", token, {
        ...cookieOptions,
        expires: expiresAt,
      });
      res.json({
        id: user.id,
        name: user.name,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        personId: user.personId,
      });
    } catch (error) {
      next(error);
    }
  },
);

app.use("/api", authentication(prisma));
app.get("/api/auth/me", (req, res) =>
  res.json({
    id: req.user.id,
    name: req.user.name,
    role: req.user.role,
    mustChangePassword: req.user.mustChangePassword,
    personId: req.user.personId,
  }),
);
app.post("/api/auth/logout", async (req, res, next) => {
  try {
    if (req.cookies.kanvia_session)
      await prisma.session.deleteMany({
        where: { tokenHash: digest(req.cookies.kanvia_session) },
      });
    res.clearCookie("kanvia_session", cookieOptions).status(204).end();
  } catch (error) {
    next(error);
  }
});
app.post("/api/auth/password", async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!(await verifyPassword(user, req.body.currentPassword)))
      return res.status(401).json({ error: "Contraseña incorrecta" });
    if (
      typeof req.body.newPassword !== "string" ||
      req.body.newPassword.length < 12 ||
      req.body.newPassword.length > 256
    )
      return res
        .status(400)
        .json({ error: "La contraseña debe tener entre 12 y 256 caracteres" });
    const passwordHash = await argon2.hash(req.body.newPassword, {
      type: argon2.argon2id,
    });
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false },
      }),
      prisma.session.deleteMany({ where: { userId: user.id } }),
    ]);
    res.clearCookie("kanvia_session", cookieOptions).status(204).end();
  } catch (error) {
    next(error);
  }
});
app.get("/api/boards", async (req, res, next) => {
  try {
    const boards = await prisma.board.findMany({
      where: { archivedAt: null },
      include: {
        columns: { where: { archivedAt: null }, orderBy: { position: "asc" } },
        lanes: { where: { archivedAt: null }, orderBy: { position: "asc" } },
        cards: {
          where: { archivedAt: null },
          include: {
            assignments: { include: { person: true } },
            clients: { include: { client: true } },
          },
        },
      },
      orderBy: require("./domain/board-order"),
    });
    res.json(boards);
  } catch (error) {
    next(error);
  }
});
app.post("/api/admin/service-token", async (req, res, next) => {
  try {
    if (req.user.role !== "ADMIN")
      return res
        .status(403)
        .json({ error: "Acceso reservado al administrador" });
    const service = await prisma.user.findUnique({
      where: { username: "automatizacion" },
    });
    if (!service?.active || service.role !== "SERVICE")
      return res
        .status(409)
        .json({ error: "La cuenta de servicio no está activa" });
    const token = randomToken();
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${service.id} FOR UPDATE`;
      await tx.apiToken.updateMany({
        where: { userId: service.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.apiToken.create({
        data: { userId: service.id, tokenHash: digest(token) },
      });
    });
    res.set("Cache-Control", "no-store").status(201).json({ token });
  } catch (error) {
    next(error);
  }
});
app.delete("/api/admin/service-token", async (req, res, next) => {
  try {
    if (req.user.role !== "ADMIN")
      return res
        .status(403)
        .json({ error: "Acceso reservado al administrador" });
    await prisma.apiToken.updateMany({
      where: { user: { username: "automatizacion" }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});
app.use("/api", require("./kanban")(prisma));
app.use("/api", require("./snapshot")(prisma));
app.use("/api", require("./agentic/assignee-recommendation/routes")(prisma));
app.use("/api", require("./agentic/project-risk/routes")(prisma));
app.use("/api", require("./agentic/tool-use-board-question/routes")(prisma));
app.use("/api", require("./agentic/react-stalled-card/routes")(prisma));
app.use("/api/admin", require("./admin")(prisma));
app.use("/api/admin", require("./import")(prisma));
app.use("/api", (req, res) =>
  res.status(404).json({ error: "Ruta no disponible" }),
);
app.use(
  express.static(require("node:path").resolve(__dirname, "../dist"), {
    index: "index.html",
  }),
);
app.use((error, req, res, next) => {
  console.error("Error de API", error.message);
  res
    .status(
      error.status ||
        (error.name === "ZodError" ? 400 : error.code === "P2025" ? 404 : 500),
    )
    .json({
      error: error.status
        ? error.message
        : error.name === "ZodError"
          ? "Datos inválidos"
          : "Error interno",
      ...(error.publicCode ? { code: error.publicCode } : {}),
    });
});

if (require.main === module)
  require("./bootstrap")(prisma)
    .then(() =>
      app.listen(
        Number(process.env.PORT || 3000),
        process.env.HOST || "0.0.0.0",
      ),
    )
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
      prisma.$disconnect();
    });
module.exports = { app, prisma };
