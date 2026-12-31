// MUNDO DE EJEMPLO — datos inventados y fecha fija, para que el resultado se pueda comparar.
// Cámbialo sin miedo: agrega tarjetas, notas engañosas o una cadena más larga.
const card = (ref, name, jira, meaning, stageDays, hours, extra = {}) => ({
  id: ref,
  ref,
  name,
  jira,
  description: "",
  board: "Pagos",
  column: {
    pendiente: "Pendiente",
    en_desarrollo: "En desarrollo",
    bloqueada: "Bloqueado",
    terminada: "Terminado",
  }[meaning],
  meaning,
  stageDays,
  hours,
  clients: [],
  assignees: [],
  notes: [],
  ...extra,
});
const TODAY = "2026-12-30";
const who = (name, hours, dueDate, completed = false) => ({
  name,
  hours,
  dueDate,
  completed,
  overdue: !completed && !!dueDate && dueDate < TODAY,
});

const world = {
  today: TODAY,
  people: [
    { name: "Carmen Vidal", weeklyHours: 40 },
    { name: "Luis Prado", weeklyHours: 40 },
    { name: "Ana Ruiz", weeklyHours: 20 },
    { name: "Andrés Peña", weeklyHours: 40 },
  ],
  cards: [
    // La cadena de ReAct: T1 → T4 (código JIRA) → T7 (solo palabras, sin código).
    card("T1", "Consulta de saldo en la app", "PAG-101", "bloqueada", 9, 16, {
      clients: ["Banco Norte"],
      assignees: [who("Ana Ruiz", 16, "2026-12-22")],
      notes: [
        {
          at: "2026-12-19",
          text: "Pantallas listas y revisadas con el cliente.",
        },
        {
          at: "2026-12-21",
          text: "Detenida hasta que PAG-87 publique la versión nueva del servicio.",
        },
      ],
    }),
    card(
      "T2",
      "Reporte mensual de transacciones",
      "PAG-95",
      "en_desarrollo",
      4,
      12,
      {
        clients: ["Banco Norte"],
        assignees: [who("Carmen Vidal", 12, "2026-12-28")],
      },
    ),
    card(
      "T3",
      "Alertas de fraude por correo",
      "PAG-98",
      "en_desarrollo",
      2,
      20,
      {
        clients: ["Seguros Sol"],
        assignees: [
          who("Carmen Vidal", 10, "2027-01-08"),
          who("Luis Prado", 10, "2026-12-24"),
        ],
      },
    ),
    card(
      "T4",
      "Exponer servicio de cuentas",
      "PAG-87",
      "en_desarrollo",
      12,
      24,
      {
        assignees: [who("Luis Prado", 24, null)],
        notes: [
          {
            at: "2026-12-23",
            text: "El código está terminado. No se puede publicar porque el certificado del ambiente de pruebas está vencido.",
          },
        ],
      },
    ),
    card("T5", "Ajustar textos legales", "PAG-77", "pendiente", 20, 3, {
      clients: ["Seguros Sol"],
      assignees: [who("Carmen Vidal", 3, "2026-12-18")],
    }),
    // Señuelo: habla del mismo tema, pero ya está terminada y es de otro ambiente.
    card(
      "T6",
      "Renovar certificado de producción",
      "OPS-11",
      "terminada",
      30,
      2,
      {
        board: "Infraestructura",
        assignees: [who("Andrés Peña", 2, "2026-11-28", true)],
        notes: [
          {
            at: "2026-11-27",
            text: "Certificado de producción renovado por un año.",
          },
        ],
      },
    ),
    card(
      "T7",
      "Renovar certificado del ambiente de pruebas",
      "OPS-15",
      "pendiente",
      15,
      2,
      {
        board: "Infraestructura",
        notes: [
          {
            at: "2026-12-16",
            text: "Andrés la dejó al salir a vacaciones y nadie la ha retomado.",
          },
        ],
      },
    ),
    card(
      "T8",
      "Migrar base de datos de reportes",
      "OPS-20",
      "en_desarrollo",
      6,
      30,
      {
        board: "Infraestructura",
        assignees: [who("Luis Prado", 30, "2027-01-15")],
      },
    ),
    card("T9", "Cierre de auditoría", "PAG-60", "terminada", 8, 5, {
      assignees: [who("Carmen Vidal", 5, "2026-12-20")].map((a) => ({
        ...a,
        overdue: false,
      })),
    }),
  ],
};

module.exports = { world };
