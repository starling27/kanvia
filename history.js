import { checkDistribution } from "./allocation";
export const DAY = 86400000;
const byId = (list, id) => list.find((x) => x.id === id);
const cards = (b) => b.columns.flatMap((c) => c.cards);
const stage = (c) => ({ id: c.id, name: c.name, color: c.color });
function snapshot(data, b, c, t) {
  const lane = byId(b.lanes, t.lane);
  return {
    totalHours: t.totalHours ?? null,
    column: stage(c),
    lane: { id: lane.id, name: lane.name },
    people: t.links.map((l) => ({ ...l, name: byId(data.people, l.id).name })),
  };
}
const same = (a, b) =>
  a.column.id === b.column.id &&
  a.column.name === b.column.name &&
  a.lane.id === b.lane.id &&
  a.lane.name === b.lane.name &&
  (a.totalHours ?? null) === (b.totalHours ?? null) &&
  a.people.length === b.people.length &&
  a.people.every((p) => {
    const x = byId(b.people, p.id);
    return (
      x &&
      p.name === x.name &&
      p.date === x.date &&
      (p.hours ?? null) === (x.hours ?? null)
    );
  });

// The same commit path handles edits, drag and drop, catalog changes and deletion.
export function recordChanges(data, previous, now = Date.now()) {
  for (const b of data.boards) {
    const old = previous && byId(previous.boards, b.id);
    b.trackingSince ??= now;
    b.removed ??= [];
    const active = new Set();
    for (const c of b.columns)
      for (const t of c.cards) {
        active.add(t.id);
        const current = snapshot(data, b, c, t);
        if (!t.history) t.history = [];
        const last = t.history.at(-1);
        if (!last || !same(last, current))
          t.history.push({ at: Math.max(now, last?.at || 0), ...current });
      }
    if (old)
      for (const t of cards(old))
        if (!active.has(t.id)) {
          // Only keep anonymous stage intervals for past daily totals.
          b.removed.push({
            until: Math.max(now, t.history.at(-1).at),
            sample: !!t.sample,
            history: t.history
              .filter((e, i, a) => !i || a[i - 1].column.id !== e.column.id)
              .map(({ at, column }) => ({ at, column })),
          });
        }
  }
  data.version = 4;
  return data;
}

export function migrate(data, now = Date.now()) {
  for (const b of data.boards) {
    b.trackingSince = now;
    b.removed = [];
    for (const t of cards(b)) {
      delete t.history;
      delete t.sample;
      t.partial = true;
    }
  }
  return recordChanges(data, null, now);
}

// Sample dates are used only for the freshly generated demonstration board.
export function sampleHistory(data, now = Date.now()) {
  const b = data.boards[0];
  b.trackingSince = now - 20 * DAY;
  b.removed = [];
  const ages = [[2, 1, 0.3], [5, 2], [10, 8, 7], [12, 8], [14, 12], [17], [19]];
  b.columns.forEach((c, i) =>
    c.cards.forEach((t, j) => {
      const age = ages[i][j];
      t.sample = true;
      t.history = [];
      t.totalHours = [10, 6, 12, 8, 4, 2, 3][i];
      t.links.forEach(
        (l, idx) =>
          (l.hours =
            t.links.length === 1
              ? t.totalHours
              : (idx === 0 ? 0.75 : 0.25) * t.totalHours),
      );
      for (let k = 0; k <= i; k++) {
        const entry = snapshot(data, b, b.columns[k], t);
        if (k < i) {
          entry.lane = { id: b.lanes[2].id, name: b.lanes[2].name };
          const p = data.people[(i + j + k) % data.people.length];
          entry.people = [
            {
              id: p.id,
              name: p.name,
              date: t.links[0].date,
              hours: t.totalHours,
            },
          ];
        }
        const elapsed =
          i === 2 ? k * 1.4 : (k * (age - 1 - j * 0.3)) / Math.max(i, 1);
        t.history.push({
          at: Math.round(now - (age - elapsed) * DAY),
          ...entry,
        });
      }
    }),
  );
  data.version = 4;
  return data;
}
export function validateHistory(data) {
  const time = (n) => Number.isSafeInteger(n) && n > 0 && n < 8640000000000000;
  const named = (x) =>
    x &&
    typeof x.id === "string" &&
    typeof x.name === "string" &&
    x.name.trim();
  for (const b of data.boards) {
    if (!time(b.trackingSince) || !Array.isArray(b.removed)) throw Error();
    function validate(t, deleted) {
      if (!Array.isArray(t.history) || !t.history.length) throw Error();
      let start = b.trackingSince;
      for (const e of t.history) {
        if (
          !time(e.at) ||
          e.at < start ||
          !named(e.column) ||
          !Number.isInteger(e.column.color) ||
          e.column.color < 0 ||
          e.column.color > 7
        )
          throw Error();
        if (
          !deleted &&
          (!named(e.lane) ||
            !Array.isArray(e.people) ||
            !e.people.length ||
            !e.people.every(
              (p) =>
                named(p) &&
                typeof p.date === "string" &&
                /^\d{4}-\d\d-\d\d$/.test(p.date) &&
                new Date(p.date).toISOString().slice(0, 10) === p.date,
            ))
        )
          throw Error();
        if (!deleted) checkDistribution(e.totalHours, e.people);
        start = e.at;
      }
      if (deleted && (!time(t.until) || t.until < start)) throw Error();
    }
    for (const c of b.columns)
      for (const t of c.cards) {
        validate(t, false);
        checkDistribution(t.totalHours, t.links);
        if (!same(t.history.at(-1), snapshot(data, b, c, t))) throw Error();
      }
    for (const t of b.removed) validate(t, true);
  }
  return data;
}

export function durations(card, now = Date.now()) {
  const h = card.history,
    totals = new Map();
  let entered = h[0].at;
  h.forEach((e, i) => {
    const id = e.column.id;
    if (!totals.has(id)) totals.set(id, { ...e.column, ms: 0, visits: 0 });
    const row = totals.get(id);
    Object.assign(row, e.column);
    if (!i || h[i - 1].column.id !== id || (h[i - 1].archived && !e.archived)) {
      entered = e.at;
      row.visits++;
    }
    if (!e.archived) row.ms += Math.max(0, (h[i + 1]?.at ?? now) - e.at);
  });
  return {
    age: Math.max(0, now - h[0].at),
    current: Math.max(0, now - entered),
    entered,
    totals: [...totals.values()],
  };
}

export function dailyFlow(board, days, includeSample = true, now = Date.now()) {
  const stages = new Map(
    board.columns.map((c) => [
      c.id,
      { ...stage(c), wait: [], arrivals: 0, departures: 0 },
    ]),
  );
  const items = [...cards(board), ...board.removed].filter(
    (t) => includeSample || !t.sample,
  );
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  const cuts = [];
  for (
    let day = new Date(start);
    day.getTime() <= now;
    day.setDate(day.getDate() + 1)
  ) {
    const next = new Date(day);
    next.setDate(next.getDate() + 1);
    const end = Math.min(now, next.getTime() - 1);
    if (end >= board.trackingSince)
      cuts.push({ at: day.getTime(), end, counts: new Map(), total: 0 });
  }
  for (const t of items) {
    let cursor = 0;
    const h = t.history;
    for (const e of h)
      if (!stages.has(e.column.id))
        stages.set(e.column.id, {
          ...e.column,
          archived: true,
          wait: [],
          arrivals: 0,
          departures: 0,
        });
    for (const cut of cuts) {
      if (cut.end < h[0].at || cut.end >= t.until) continue;
      while (cursor + 1 < h.length && h[cursor + 1].at <= cut.end) cursor++;
      if (h[cursor].archived) continue;
      const id = h[cursor].column.id;
      cut.counts.set(id, (cut.counts.get(id) || 0) + 1);
      cut.total++;
    }
    let previous;
    for (const e of h) {
      if (previous === e.column.id) continue;
      if (e.at >= start.getTime() && e.at <= now) {
        if (previous) stages.get(previous).departures++;
        if (previous || !t.partial) stages.get(e.column.id).arrivals++;
      }
      previous = e.column.id;
    }
    if (!t.until) stages.get(previous).wait.push(durations(t, now).current);
  }
  const rows = [...stages.values()].map((s) => ({
    ...s,
    count: s.wait.length,
    delta: s.wait.length - (cuts[0]?.counts.get(s.id) || 0),
    average: s.wait.length
      ? s.wait.reduce((n, x) => n + x, 0) / s.wait.length
      : 0,
    longest: s.wait.reduce((a, x) => Math.max(a, x), 0),
  }));
  const candidate =
    cuts.length < 2
      ? null
      : rows
          .filter(
            (r) =>
              !r.archived &&
              r.id !== board.columns.at(-1).id &&
              r.delta > 0 &&
              r.count >= 2,
          )
          .sort((a, b) => b.delta - a.delta || b.average - a.average)[0];
  return { cuts, rows, candidate };
}
