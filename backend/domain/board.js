const { z } = require("zod");
const boardType = z.enum(["PRIMARY", "SECONDARY"]);
const stageType = z.enum([
  "OTHER",
  "BACKLOG",
  "IN_PROGRESS",
  "BLOCKED",
  "DONE",
]);
const jira = z
  .string()
  .trim()
  .max(80)
  .transform((value) => value.toUpperCase() || null)
  .nullable();
module.exports = { boardType, stageType, jira };
