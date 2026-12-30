// Gestión de tableros: administración y la cuenta de servicio (MCP).
// Lista explícita: lo que no figure aquí queda reservado a administración.
const serviceRoutes = [
  ["POST", /^\/api\/boards$/],
  ["PUT", /^\/api\/columns\/[^/]+\/wip$/],
  ["GET", /^\/api\/alerts$/],
  ["POST", /^\/api\/cards\/[^/]+\/archive$/],
  ["POST", /^\/api\/admin\/boards\/[^/]+\/(columns|lanes)$/],
  ["PATCH", /^\/api\/admin\/structure\/(boards|columns|lanes)\/[^/]+$/],
  ["POST", /^\/api\/admin\/structure\/(boards|columns|lanes)\/[^/]+\/archive$/],
  ["GET", /^\/api\/admin\/archive$/],
  ["POST", /^\/api\/admin\/assignments\/[^/]+\/complete$/],
];

function canManage(req) {
  if (req.user.role === "ADMIN") return true;
  if (req.user.role !== "SERVICE") return false;
  const path = req.baseUrl + req.path;
  return serviceRoutes.some(
    ([method, pattern]) => method === req.method && pattern.test(path),
  );
}

const adminOrService = (req, res, next) =>
  canManage(req)
    ? next()
    : res.status(403).json({ error: "Acceso reservado al administrador" });

module.exports = { canManage, adminOrService };
