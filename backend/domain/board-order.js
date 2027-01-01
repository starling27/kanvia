// PRIMARY precedes SECONDARY. Boards without historical evidence sort last.
module.exports = [
  { type: "asc" },
  { orderSince: { sort: "asc", nulls: "last" } },
  { name: "asc" },
  { id: "asc" },
];
