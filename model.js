import { migrate, sampleHistory, validateHistory } from "./history";
export const key = "kanvia-local-v1";
export const uid = () =>
  crypto.randomUUID?.() ||
  Date.now().toString(36) + Math.random().toString(36).slice(2);
export const colors = [
  "#6887f5",
  "#efaa39",
  "#a57af0",
  "#24b8b0",
  "#56b977",
  "#f48668",
  "#df72ae",
  "#8291a6",
];
export const fold = (s) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
export const iso = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};
export function dateLabel(value, year = false) {
  const [y, m, d] = value.split("-");
  return (
    +d +
    " " +
    "ene feb mar abr may jun jul ago sep oct nov dic".split(" ")[m - 1] +
    (year ? " " + y : "")
  );
}
export function defaultLanes() {
  return ["Urgente", "Importante", "Normal"].map((name, i) => ({
    id: uid(),
    name,
    color: i,
  }));
}
export function initialData() {
  const catalog = (names) =>
    names.map(([name, color]) => ({ id: uid(), name, color }));
  const people = catalog([
    ["Laura Gómez", 0],
    ["Carlos Ruiz", 1],
    ["Ana Torres", 2],
    ["Mateo Díaz", 3],
    ["Sofía Vargas", 4],
    ["Diego Pérez", 5],
  ]);
  const clients = catalog([
    ["PC Smart", 0],
    ["Papelería 1A", 2],
    ["Muebles y Diseños", 3],
    ["Ferreros", 1],
    ["Rimax", 4],
    ["Alalumas", 5],
    ["Jumbo", 6],
    ["Imusa", 7],
  ]);
  const card = (num, desc, cl, ...links) => ({
    id: uid(),
    name: "Factura #" + num,
    desc,
    clients: [cl].flat().map((i) => clients[i].id),
    links: links.map(([i, day]) => ({ id: people[i].id, date: iso(day) })),
  });
  const columns = [
    [
      "Solicitud de pago",
      [
        card(
          9321,
          "Compra de equipos de cómputo para el área comercial.",
          0,
          [0, 0],
          [1, 2],
        ),
        card(2728, "Suministros de oficina y papelería.", 1, [2, 2]),
        card(
          3412,
          "Anticipo para la adecuación de la sala de reuniones.",
          2,
          [3, 4],
          [4, 5],
        ),
      ],
    ],
    [
      "Revisión",
      [
        card(
          347,
          "Verificar la orden de compra y los soportes de entrega.",
          5,
          [1, -1],
        ),
        card(
          390,
          "Revisión de cantidades y valores facturados.",
          3,
          [4, 1],
          [0, 3],
        ),
      ],
    ],
    [
      "Aprobación",
      [
        card(2745, "Aprobación de presupuesto mensual.", 1, [2, 0], [3, 1]),
        card(8907, "Mobiliario para la nueva sede.", 4, [5, 3]),
        card(453, "Validar descuentos acordados con el proveedor.", 3, [0, 5]),
      ],
    ],
    [
      "Programación",
      [
        card(
          4275,
          "Programar transferencia bancaria del primer anticipo.",
          0,
          [3, 1],
        ),
        card(7355, "Pago de insumos de cafetería.", 7, [4, 4], [1, 5]),
      ],
    ],
    [
      "Pago",
      [
        card(394, "Realizar pago por transferencia electrónica.", 3, [5, 0]),
        card(2747, "Procesar el saldo pendiente.", 1, [2, 2], [0, 3]),
      ],
    ],
    [
      "Registro contable",
      [card(2758, "Registrar el comprobante de egreso.", 1, [1, 3])],
    ],
    [
      "Confirmación",
      [
        card(
          342,
          "Enviar el soporte y confirmar la recepción del pago.",
          6,
          [0, 1],
          [5, 2],
        ),
      ],
    ],
  ].map(([name, cards], i) => ({ id: uid(), name, cards, color: i }));
  const active = uid(),
    lanes = defaultLanes();
  const distribution = [[0, 1, 2], [0, 1], [0, 1, 2], [1, 2], [0, 2], [1], [2]];
  columns.forEach((col, i) =>
    col.cards.forEach((card, j) => (card.lane = lanes[distribution[i][j]].id)),
  );
  return sampleHistory({
    version: 4,
    active,
    people,
    clients,
    boards: [{ id: active, name: "Gestión de pagos", columns, lanes }],
  });
}
export const allCards = (data) =>
  data.boards.flatMap((board) =>
    board.columns.flatMap((col) =>
      col.cards.map((card) => ({ card, col, board })),
    ),
  );
export function readBackup(raw) {
  const d = JSON.parse(raw),
    ids = new Set();
  function item(x, hasColor = true) {
    if (
      !x ||
      typeof x.id !== "string" ||
      !x.id ||
      ids.has(x.id) ||
      !x.name?.trim() ||
      (hasColor && (!Number.isInteger(x.color) || !colors[x.color]))
    )
      throw Error();
    ids.add(x.id);
  }
  if (
    ![1, 2, 3, 4].includes(d.version) ||
    !Array.isArray(d.people) ||
    !Array.isArray(d.clients) ||
    !Array.isArray(d.boards)
  )
    throw Error();
  for (const c of [...d.people, ...d.clients]) item(c);
  for (const b of d.boards) {
    item(b, false);
    if (d.version === 1) b.lanes = defaultLanes();
    if (!Array.isArray(b.lanes) || !b.lanes.length) throw Error();
    for (const lane of b.lanes) item(lane);
    if (!Array.isArray(b.columns) || !b.columns.length) throw Error();
    for (const col of b.columns) {
      item(col);
      if (!Array.isArray(col.cards)) throw Error();
      for (const card of col.cards) {
        item(card, false);
        if (d.version === 1) card.lane = b.lanes[2].id;
        if (!b.lanes.some((l) => l.id === card.lane)) throw Error();
        if (
          typeof card.desc !== "string" ||
          !Array.isArray(card.clients) ||
          !Array.isArray(card.links) ||
          !card.links.length ||
          !card.clients.every((id) => d.clients.some((c) => c.id === id)) ||
          new Set(card.clients).size !== card.clients.length ||
          new Set(card.links.map((x) => x.id)).size !== card.links.length
        )
          throw Error();
        for (const link of card.links)
          if (
            !d.people.some((p) => p.id === link.id) ||
            typeof link.date !== "string" ||
            !/^\d{4}-\d\d-\d\d$/.test(link.date) ||
            new Date(link.date).toISOString().slice(0, 10) !== link.date
          )
            throw Error();
      }
    }
  }
  if (!d.boards.some((b) => b.id === d.active))
    d.active = d.boards[0]?.id || null;
  if (d.version < 3) return migrate(d);
  d.version = 4;
  return validateHistory(d);
}
export function moveCard(board, id, destination, before, lane) {
  const source = board.columns.find((c) => c.cards.some((t) => t.id === id));
  const target = board.columns.find((c) => c.id === destination);
  if (!source || !target || before === id) return;
  const [card] = source.cards.splice(
    source.cards.findIndex((t) => t.id === id),
    1,
  );
  if (lane && board.lanes.some((l) => l.id === lane)) card.lane = lane;
  const i = target.cards.findIndex((t) => t.id === before);
  target.cards.splice(i < 0 ? target.cards.length : i, 0, card);
}
