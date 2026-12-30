const crypto = require("node:crypto");
const argon2 = require("argon2");

const digest = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");
const randomToken = () => crypto.randomBytes(32).toString("base64url");
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/",
};

function authentication(prisma) {
  return async (req, res, next) => {
    try {
      const bearer = /^Bearer ([A-Za-z0-9_-]+)$/.exec(
        req.get("authorization") || "",
      );
      if (bearer) {
        const token = await prisma.apiToken.findUnique({
          where: { tokenHash: digest(bearer[1]) },
          include: { user: true },
        });
        if (
          token &&
          !token.revokedAt &&
          token.user.active &&
          token.user.role === "SERVICE"
        )
          req.user = token.user;
      } else if (req.cookies.kanvia_session) {
        const session = await prisma.session.findUnique({
          where: { tokenHash: digest(req.cookies.kanvia_session) },
          include: { user: true },
        });
        if (session && session.expiresAt > new Date() && session.user.active)
          req.user = session.user;
      }
      if (!req.user) return res.status(401).json({ error: "Sesión no válida" });
      if (
        req.user.mustChangePassword &&
        req.path !== "/auth/password" &&
        req.path !== "/auth/me" &&
        req.path !== "/auth/logout"
      ) {
        return res
          .status(403)
          .json({
            error: "Debe cambiar la contraseña",
            code: "PASSWORD_CHANGE_REQUIRED",
          });
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

async function verifyPassword(user, password) {
  if (
    !user ||
    !user.active ||
    !user.passwordHash ||
    typeof password !== "string"
  )
    return false;
  return argon2.verify(user.passwordHash, password);
}

module.exports = {
  authentication,
  digest,
  randomToken,
  cookieOptions,
  verifyPassword,
};
