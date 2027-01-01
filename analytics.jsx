import { hoursText, distribution, shareLabel } from "./allocation";
import React, { useState, useMemo } from "react";
import {
  Clock3,
  Flag,
  Users,
  ChartArea,
  Columns3,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { DAY, durations, dailyFlow } from "./history";
import { colors, dateLabel } from "./model";
const days = (ms) => Math.floor(ms / DAY);
const dayText = (ms) => days(ms) + " " + (days(ms) === 1 ? "día" : "días");
function span(ms) {
  const hours = Math.floor(ms / 3600000) % 24,
    minutes = Math.floor(ms / 60000) % 60;
  return (
    [
      days(ms) ? days(ms) + " d" : "",
      hours ? hours + " h" : "",
      !days(ms) && minutes ? minutes + " min" : "",
    ]
      .filter(Boolean)
      .join(" ") || "<1 min"
  );
}
const date = (at, time = false) =>
  new Date(at).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
const shortDate = (at) =>
  new Date(at)
    .toLocaleDateString("es-ES", { day: "numeric", month: "short" })
    .replace(" de ", " ");
const dayLabel = (n) => (n === 1 ? "1 tarjeta" : n + " tarjetas");
export function Age({ card }) {
  const { age, current } = durations(card);
  return (
    <div
      className="ages row"
      title={
        (card.partial ? "Seguimiento desde " : "Creada el ") +
        date(card.history[0].at, true) +
        " · " +
        span(current) +
        " en esta visita"
      }
    >
      <Clock3 />
      <span>
        {days(age)} d {card.partial ? "registrados" : "total"}
      </span>
      <i /> <span>{days(current)} d en etapa</span>
    </div>
  );
}
function changeTitle(e, prev, partial) {
  if (!prev) return partial ? "Inicio del seguimiento" : "Tarjeta creada";
  const fields = [];
  if (e.column.id !== prev.column.id) fields.push("Cambio de etapa");
  else if (e.column.name !== prev.column.name) fields.push("Etapa renombrada");
  if (e.lane.id !== prev.lane.id) fields.push("Cambio de prioridad");
  else if (e.lane.name !== prev.lane.name) fields.push("Carril renombrado");
  const from = new Map(prev.people.map((p) => [p.id, p]));
  const added = e.people.filter((p) => !from.has(p.id));
  const removed = prev.people.filter(
    (p) => !e.people.some((x) => p.id === x.id),
  );
  if (added.length)
    fields.push("Se asignó a " + added.map((p) => p.name).join(", "));
  if (removed.length)
    fields.push("Se retiró a " + removed.map((p) => p.name).join(", "));
  if (e.people.some((p) => from.has(p.id) && from.get(p.id).date !== p.date))
    fields.push("Cambio de compromiso");
  if (e.people.some((p) => from.has(p.id) && from.get(p.id).name !== p.name))
    fields.push("Nombre actualizado");
  if ((prev.totalHours ?? null) !== (e.totalHours ?? null))
    fields.push("Cambio de complejidad");
  if (
    e.people.some(
      (p) =>
        from.has(p.id) && (p.hours ?? null) !== (from.get(p.id).hours ?? null),
    )
  )
    fields.push("Redistribución de horas");
  return fields.join(" · ");
}
export function Timeline({ card, showName = true }) {
  const { age, current, totals } = durations(card),
    history = card.history;
  return (
    <section className="timeline">
      {showName && <h3>{card.name}</h3>}
      <div className="timemeta">
        {card.partial ? "Seguimiento desde el " : "Creada el "}
        {date(history[0].at, true)}
        {card.sample ? " · Ejemplo" : ""}
      </div>
      {card.partial && (
        <p className="timewarn">
          Se desconoce la fecha de creación. Los tiempos cubren el historial
          disponible.
        </p>
      )}
      <div className="timemetrics">
        <div>
          <small>
            {card.partial ? "Tiempo registrado" : "Desde la creación"}
          </small>
          <strong>{dayText(age)}</strong>
        </div>
        <div>
          <small>Estancia actual</small>
          <strong>{span(current)}</strong>
        </div>
        <div>
          <small>Etapas visitadas</small>
          <strong>{totals.length}</strong>
        </div>
      </div>
      <h3>Tiempo acumulado por columna</h3>
      <div className="staylist">
        {totals.map((row) => (
          <div key={row.id} className="stay">
            <span>{row.name}</span>
            <div className="track">
              <div
                style={{
                  width: (age ? (row.ms / age) * 100 : 0) + "%",
                  background: colors[row.color],
                }}
              />
            </div>
            <small>
              {row.visits === 1 ? "1 visita" : row.visits + " visitas"}
            </small>
            <b title={dayText(row.ms)}>{span(row.ms)}</b>
          </div>
        ))}
      </div>
      <p className="timehint">
        Cada día equivale a 24 horas. Las visitas repetidas se suman antes de
        redondear.
      </p>
      <h3>Línea de tiempo</h3>
      <ol className="events">
        {history.map((e, i) => (
          <li key={i} style={{ "--event": colors[e.column.color] }}>
            <div className="eventdate">
              {date(e.at, true)}
              {i === history.length - 1 && <em>Actual</em>}
            </div>
            <strong>
              {e.type === "NOTE"
                ? "Nota de seguimiento"
                : e.type === "COMPLETION"
                  ? "Confirmación de compromiso"
                  : e.type === "ARCHIVED"
                    ? "Tarjeta archivada"
                    : e.type === "RESTORED"
                      ? "Tarjeta restaurada"
                      : changeTitle(e, history[i - 1], card.partial)}
            </strong>
            {e.note && <p className="whitespace-pre-wrap">{e.note}</p>}
            <small>
              {e.actor || "Registro local"} · {e.type || ""}
            </small>
            <div className="row">
              <Columns3 />
              {e.column.name}
              <Flag />
              {e.lane.name}
            </div>
            {e.totalHours ? (
              <div className="eventhours">
                Complejidad · {hoursText(e.totalHours)}
                {!e.people.some((p) => p.kind === "VIRTUAL") &&
                  distribution(e.totalHours, e.people).remaining > 0 &&
                  " · " +
                    hoursText(
                      distribution(e.totalHours, e.people).remaining / 100,
                    ) +
                    " sin asignar"}
              </div>
            ) : (
              <div className="nohours">Sin estimación de horas</div>
            )}
            {e.people.map((p) => (
              <div className="row" key={p.id}>
                <Users />
                {p.name}{" "}
                {p.kind === "VIRTUAL" && (
                  <span className="virtual-badge">Virtual</span>
                )}{" "}
                <span>
                  · {p.date ? dateLabel(p.date, true) : "Fecha pendiente"}
                </span>
                {e.totalHours && (
                  <b className="eventshare">{shareLabel(p, e.totalHours)}</b>
                )}
              </div>
            ))}
          </li>
        ))}
      </ol>
    </section>
  );
}
function Chart({ cuts, rows }) {
  const [hover, setHover] = useState(null);
  const active = Math.max(
      0,
      Math.min(hover ?? cuts.length - 1, cuts.length - 1),
    ),
    point = cuts[active];
  const W = 630,
    H = 237,
    L = 33,
    T = 12,
    B = 201,
    R = 615,
    S = R - L;
  const peak = cuts.reduce((n, x) => Math.max(x.total, n), 1);
  const tick = Math.max(1, Math.ceil(peak / 5)),
    ymax = Math.max(tick * 2, Math.ceil(peak / tick) * tick);
  const y = (n) => B - ((B - T) * n) / ymax;
  const x = (i) => L + S * (cuts.length === 1 ? 0.5 : i / (cuts.length - 1));
  const totals = cuts.map(() => 0);
  const layers = rows
    .slice()
    .reverse()
    .map((row) => {
      const bottom = totals.slice();
      const top = cuts.map(
        (cut, i) => (totals[i] += cut.counts.get(row.id) || 0),
      );
      const coords = (values) =>
        values.length === 1
          ? [
              [L, y(values[0])],
              [R, y(values[0])],
            ]
          : values.map((n, i) => [x(i), y(n)]);
      return {
        row,
        points: coords(top)
          .concat(coords(bottom).reverse())
          .map((a) => a.join(","))
          .join(" "),
      };
    });
  const labels = Array.from({ length: Math.min(6, cuts.length) }, (_, i) =>
    Math.round(
      (i * (cuts.length - 1)) / Math.max(1, Math.min(5, cuts.length - 1)),
    ),
  );
  return (
    <div className="chartgrid">
      <div className="graph">
        <svg
          viewBox={"0 0 " + W + " " + H}
          role="img"
          aria-label="Tarjetas por etapa al cierre de cada día"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setHover(
              Math.round(
                ((((e.clientX - r.left) / r.width) * W - L) / S) *
                  (cuts.length - 1),
              ),
            );
          }}
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setHover(
              Math.round(
                ((((e.clientX - r.left) / r.width) * W - L) / S) *
                  (cuts.length - 1),
              ),
            );
          }}
        >
          {Array.from({ length: ymax / tick + 1 }, (_, i) => (
            <g key={i}>
              <line
                x1={L}
                y1={y(i * tick)}
                x2={R}
                y2={y(i * tick)}
                stroke="#e4e8f2"
              />
              <text x={L - 9} y={y(i * tick) + 4} textAnchor="end">
                {i * tick}
              </text>
            </g>
          ))}
          {layers.map(({ row, points }) => (
            <polygon
              key={row.id}
              points={points}
              fill={colors[row.color]}
              fillOpacity=".88"
            />
          ))}
          {labels.map((i) => (
            <text
              key={i}
              x={x(i)}
              y={B + 22}
              textAnchor={
                cuts.length === 1
                  ? "middle"
                  : i === 0
                    ? "start"
                    : i === cuts.length - 1
                      ? "end"
                      : "middle"
              }
            >
              {shortDate(cuts[i].at)}
            </text>
          ))}
          <line
            x1={x(active)}
            x2={x(active)}
            y1={T}
            y2={B}
            stroke="#30375a"
            strokeDasharray="4 3"
          />
          <circle
            cx={x(active)}
            cy={y(point.total)}
            r="4.5"
            fill="#2d3350"
            stroke="white"
            strokeWidth="2"
          />
        </svg>
        <p className="timehint">
          {cuts.length === 1
            ? "Solo hay un día registrado. El gráfico se ampliará con los próximos días."
            : "Cada franja muestra cuántas tarjetas había en una etapa al cierre del día. Hoy refleja el estado actual."}
        </p>
      </div>
      <div className="dailycounts">
        <div className="row between">
          <button
            aria-label="Día anterior"
            className="icon"
            disabled={!active}
            onClick={() => setHover(active - 1)}
          >
            <ChevronLeft />
          </button>
          <strong>{date(point.at)}</strong>
          <button
            aria-label="Día siguiente"
            className="icon"
            disabled={active === cuts.length - 1}
            onClick={() => setHover(active + 1)}
          >
            <ChevronRight />
          </button>
        </div>
        {rows.map((r) => (
          <div className="row legenditem" key={r.id}>
            <i className="dot" style={{ background: colors[r.color] }} />
            <span>
              {r.name}
              {r.archived ? " (eliminada)" : ""}
            </span>
            <b>{point.counts.get(r.id) || 0}</b>
          </div>
        ))}
        <div className="row between legendtotal">
          <strong>Total</strong>
          <strong>{point.total}</strong>
        </div>
      </div>
    </div>
  );
}

function StageQueue({ column, now, demo }) {
  const list = column.cards
    .filter((c) => demo || !c.sample)
    .map((c) => ({
      card: c,
      latest: c.history.at(-1),
      ms: durations(c, now).current,
    }))
    .sort((a, b) => b.ms - a.ms);
  return (
    <div className="queue">
      <strong>Tarjetas actuales en {column.name} · Mayor espera primero</strong>
      {list.map(({ card, latest, ms }) => (
        <div className="row between" key={card.id}>
          <div>
            <b>{card.name}</b>
            <small>
              {latest.lane.name} · {latest.people.map((p) => p.name).join(", ")}
            </small>
          </div>
          <b>{span(ms)}</b>
        </div>
      ))}
    </div>
  );
}
export function Flow({ board, now }) {
  const [selected, select] = useState(null);
  const [period, setPeriod] = useState(14),
    [demo, showDemo] = useState(true);
  const all = board.columns.flatMap((c) => c.cards).concat(board.removed);
  const samples = all.some((t) => t.sample);
  const { cuts, rows, candidate } = useMemo(
    () => dailyFlow(board, period, demo, now),
    [board, period, demo, now],
  );
  return (
    <section className="analytics">
      <div className="row between flowtop">
        <div>
          <h3>{board.name}</h3>
          <small>
            Todo el tablero ·{" "}
            {cuts.length ? date(cuts[0].at) + " – " + date(now) : "Sin datos"}
          </small>
        </div>
        <div className="row">
          {samples && (
            <label className="row">
              <input
                type="checkbox"
                checked={demo}
                onChange={(e) => showDemo(e.target.checked)}
              />
              Incluir ejemplos
            </label>
          )}
          <select
            aria-label="Periodo del flujo"
            value={period}
            onChange={(e) => setPeriod(+e.target.value)}
          >
            {[7, 14, 30, 90, 365].map((n) => (
              <option value={n} key={n}>
                Últimos {n} días
              </option>
            ))}
          </select>
        </div>
      </div>
      {cuts.length && all.some((t) => demo || !t.sample) ? (
        <>
          <Chart key={period + "-" + demo} rows={rows} cuts={cuts} />
          <div className="insight">
            <TrendingUp />
            <div>
              {candidate ? (
                <>
                  <strong>Posible cuello de botella en {candidate.name}</strong>
                  <p>
                    Pasó de {dayLabel(candidate.count - candidate.delta)} a{" "}
                    {dayLabel(candidate.count)}. Las tarjetas actuales llevan en
                    promedio {span(candidate.average)} en esta etapa.
                  </p>
                </>
              ) : (
                <>
                  <strong>
                    {cuts.length < 2
                      ? "Faltan días para comparar"
                      : "Sin acumulación destacada"}
                  </strong>
                  <p>
                    Revisa la espera máxima para detectar tarjetas que llevan
                    mucho tiempo en una etapa.
                  </p>
                </>
              )}
            </div>
          </div>
          <h3>Movimiento por columna</h3>
          <p className="timehint">
            Selecciona una etapa con tarjetas para consultar las esperas
            individuales.
          </p>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Etapa</th>
                  <th>Ahora</th>
                  <th>Variación</th>
                  <th>Entradas</th>
                  <th>Salidas</th>
                  <th>Estancia media</th>
                  <th>Máxima</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <React.Fragment key={r.id}>
                    <tr className={r === candidate ? "flagged" : ""}>
                      <td>
                        <div className="row">
                          <i
                            className="dot"
                            style={{ background: colors[r.color] }}
                          />
                          {r.count ? (
                            <button
                              className="stagechoice row"
                              aria-expanded={selected === r.id}
                              onClick={() =>
                                select(selected === r.id ? null : r.id)
                              }
                            >
                              {r.name}
                              <ChevronDown />
                            </button>
                          ) : (
                            r.name
                          )}
                          {r.archived ? " (eliminada)" : ""}
                        </div>
                      </td>
                      <td>{r.count}</td>
                      <td>
                        {r.delta > 0 ? "+" : ""}
                        {r.delta}
                      </td>
                      <td>{r.arrivals}</td>
                      <td>{r.departures}</td>
                      <td>{r.count ? span(r.average) : "—"}</td>
                      <td>{r.count ? span(r.longest) : "—"}</td>
                    </tr>
                    {selected === r.id && r.count > 0 && (
                      <tr>
                        <td colSpan="7">
                          <StageQueue
                            column={board.columns.find((c) => c.id === r.id)}
                            demo={demo}
                            now={now}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary>Cómo interpretar estos datos</summary>
            <p>
              La variación compara el primer cierre visible con el momento
              actual. La señal destaca la columna con mayor crecimiento positivo
              y al menos dos tarjetas. Excluye la última columna y desempata por
              estancia media. Es una pista para investigar.
            </p>
            <p>
              Las entradas incluyen altas y cambios de etapa durante el periodo.
              Las salidas cuentan movimientos hacia otra columna. Eliminar una
              tarjeta la retira del total a partir de ese momento. Las estancias
              miden la visita actual de las tarjetas que siguen en cada etapa.
            </p>
            <p>
              Se usa la hora local. Los registros importados sin historial
              cuentan desde su primera observación. Los ejemplos contienen
              movimientos simulados.
            </p>
          </details>
        </>
      ) : (
        <div className="emptyflow">
          <ChartArea />
          <h3>Todavía no hay tarjetas para analizar</h3>
          <p>El seguimiento empieza con la primera tarjeta.</p>
        </div>
      )}
    </section>
  );
}
