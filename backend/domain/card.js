const { z } = require("zod");
const error = (status, message) =>
  Object.assign(new Error(message), { status });
const money = z
  .number()
  .nonnegative()
  .max(9999999)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001);
const cardInput = z
  .object({
    name: z.string().trim().min(1).max(160),
    jira: z.string().trim().max(80).nullable().optional(),
    description: z.string().max(100000).default(""),
    totalHours: money.positive().nullable().optional(),
    columnId: z.string().min(1),
    laneId: z.string().min(1),
    assignments: z
      .array(
        z.object({
          personId: z.string().min(1),
          hours: money.nullable().optional(),
          dueDate: z
            .string()
            .regex(/^\d{4}-\d\d-\d\d$/)
            .nullable()
            .optional(),
        }),
      )
      .max(100),
    clientIds: z.array(z.string().min(1)).max(100),
  })
  .strict();
const versionInput = z.number().int().nonnegative();


module.exports = {cardInput, versionInput, error};
