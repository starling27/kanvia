import {
  units,
  hoursText,
  percentage,
  distribution,
  shareLabel,
} from "./allocation";
import { Age, Timeline, Flow } from "./analytics";
import { ChartArea, History } from "lucide-react";
import { recordChanges } from "./history";
import { BoardFields, StageSelect } from "./frontend/BoardFields";
import React, {
  useState as state,
  useRef as ref,
  useEffect as effect,
  useLayoutEffect,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  X,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeftRight,
  Columns3,
  Building2,
  Users,
  Wallet,
  Search,
  SlidersHorizontal,
  Ellipsis,
  Pencil,
  Trash2,
  CalendarDays,
  GripVertical,
  ArrowLeft,
  ArrowRight,
  CircleHelp,
  HardDrive,
  Download,
  Upload,
  LayoutDashboard,
  CircleCheck,
  CircleAlert,
  UserRoundPlus,
  ListFilter,
  PanelTop,
  SquarePen,
  ArrowUp,
  ArrowDown,
  ClipboardList,
  Save,
  Maximize2,
  Minimize2,
  Flag,
  Rows3,
} from "lucide-react";
import {
  key,
  uid,
  colors,
  fold,
  iso,
  dateLabel,
  initialData,
  allCards,
  readBackup,
  moveCard,
  defaultLanes,
} from "./model";
import { startDrag } from "./drag";
const byId = (list, id) => list.find((x) => x.id === id);
const cx = (...args) => args.filter(Boolean).join(" ");
const nouns = { people: "responsable", clients: "cliente" };
const labelOf = (type) => (type === "people" ? "Responsables" : "Clientes");
const byName = (a, b) => a.name.localeCompare(b.name, "es");
const initials = (s) =>
  s
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
const findIn = (s, q) => fold(s).includes(fold(q));
const empty = { lane: "", people: "", clients: "", date: "" };
const dateOptions = [
  ["late", "Vencidas"],
  ["today", "Para hoy"],
  ["week", "Próximos 7 días"],
];
function dueMatches(date, opt) {
  return (
    !opt ||
    (opt === "late"
      ? date < iso()
      : opt === "today"
        ? date === iso()
        : date >= iso() && date <= iso(7))
  );
}
function Icon({ label, children, className = "", ...props }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={"icon " + className}
      {...props}
    >
      {children}
    </button>
  );
}
function Avatar({ p }) {
  return (
    <span className={"avatar tone" + p.color} title={p.name}>
      {initials(p.name)}
    </span>
  );
}
function Tag({ c }) {
  return (
    <span className={"tag tone" + c.color} title={c.name}>
      {c.name}
    </span>
  );
}
function SearchBox({ value, set, placeholder, searchRef }) {
  return (
    <div className="search">
      <Search />
      <input
        ref={searchRef}
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            set("");
            e.target.blur();
          }
        }}
      />
      {value ? (
        <Icon label="Borrar búsqueda" onClick={() => set("")}>
          <X />
        </Icon>
      ) : searchRef ? (
        <kbd>/</kbd>
      ) : null}
    </div>
  );
}
function Menu({ close, children, className = "", align = "right" }) {
  const box = ref();
  useLayoutEffect(() => {
    const el = box.current,
      parent = el.parentElement;
    const place = () => {
      const r = parent.getBoundingClientRect();
      el.style.left =
        Math.max(
          8,
          Math.min(
            innerWidth - el.offsetWidth - 8,
            align === "right" ? r.right - el.offsetWidth : r.left,
          ),
        ) + "px";
      el.style.top =
        Math.max(
          8,
          r.bottom + el.offsetHeight + 12 > innerHeight &&
            r.top > el.offsetHeight + 12
            ? r.top - el.offsetHeight - 6
            : Math.min(r.bottom + 6, innerHeight - el.offsetHeight - 8),
        ) + "px";
    };
    place();
    const outside = (e) => {
      if (!parent.contains(e.target)) close();
    };
    const esc = (e) => {
      if (e.key === "Escape") close();
    };
    const scroll = (e) => {
      if (!el.contains(e.target)) place();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", esc);
    document.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", esc);
      document.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", place);
    };
  }, [close]);
  return (
    <div
      ref={box}
      className={"menu " + className}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
}
function Dialog({ title, children, close, wide = false, large = false }) {
  const box = ref();
  useLayoutEffect(() => {
    const d = box.current;
    d.showModal();
    d.querySelector("[data-focus]")?.focus();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={box}
      aria-label={title}
      className={large ? "large" : wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
      }}
    >
      <div className="dialog-body">
        <div className="row between dialog-title">
          <h2>{title}</h2>
          <Icon label="Cerrar" onClick={close}>
            <X />
          </Icon>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Actions({ close, submit = "Guardar", remove }) {
  return (
    <div className="actions row">
      {remove && (
        <Icon
          label={globalThis.__KANVIA_ONLINE__ ? "Archivar" : "Eliminar"}
          className="danger push"
          onClick={remove}
        >
          <Trash2 />
        </Icon>
      )}
      <button className="btn primary" type="submit">
        {submit}
      </button>
    </div>
  );
}
function Palette({ value, set, type }) {
  const catalog = type !== "columns";
  return (
    <div className="palette row">
      {(catalog
        ? [
            "#9068e3",
            "#6887f5",
            "#39b58e",
            "#ef935d",
            "#e275aa",
            "#31afc6",
            "#efbf46",
            "#8291a6",
          ]
        : colors
      ).map((c, i) => (
        <Icon
          label={
            (catalog
              ? [
                  "Violeta",
                  "Azul",
                  "Verde",
                  "Naranja",
                  "Rosa",
                  "Turquesa",
                  "Amarillo",
                  "Gris",
                ]
              : [
                  "Azul",
                  "Naranja",
                  "Violeta",
                  "Turquesa",
                  "Verde",
                  "Coral",
                  "Rosa",
                  "Gris",
                ])[i]
          }
          key={i}
          style={{ background: c }}
          onClick={() => set(i)}
        >
          {value === i && <Check />}
        </Icon>
      ))}
    </div>
  );
}
function NameForm({ close, item, type, save, remove, list }) {
  const [name, set] = state(item?.name || ""),
    [color, paint] = state(item?.color ?? list.length % 8),
    [error, err] = state("");
  const noun = nouns[type] || (type === "boards" ? "tablero" : "columna");
  const title = item
    ? "Editar " + noun
    : (type === "columns" ? "Nueva " : "Nuevo ") + noun;
  return (
    <Dialog title={title} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return err("Escribe un nombre.");
          if (
            list.some((x) => x.id !== item?.id && fold(x.name) === fold(name))
          )
            return err("Ya existe ese nombre. Elige uno diferente.");
          save({ id: item?.id || uid(), name: name.trim(), color });
        }}
      >
        <label>
          Nombre
          <input
            required
            data-focus
            maxLength="90"
            placeholder={
              type === "people"
                ? "Nombre y apellido"
                : "Nombre " + (type === "columns" ? "de la " : "del ") + noun
            }
            value={name}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        {type !== "boards" && (
          <>
            <span className="label">Color</span>
            <Palette type={type} value={color} set={paint} />
          </>
        )}
        {error && <div className="error">{error}</div>}
        <Actions
          close={close}
          remove={remove}
          submit={item ? "Guardar cambios" : "Crear " + noun}
        />
      </form>
    </Dialog>
  );
}
const priorityColors = [
  "#dc4256",
  "#c8760a",
  "#4770d8",
  "#129981",
  "#9053c7",
  "#c24691",
  "#637086",
  "#519522",
];
function LaneEditor({ lanes, set, board }) {
  const root = ref();
  function shift(i, by) {
    const next = lanes.slice();
    next.splice(i + by, 0, ...next.splice(i, 1));
    set(next);
  }
  return (
    <div className="lane-editor" ref={root}>
      <p className="muted">
        El primer carril tiene la mayor prioridad. Las columnas indican la
        etapa.
      </p>
      {lanes.map((lane, i) => {
        const used = board?.columns.some((c) =>
          c.cards.some((t) => t.lane === lane.id),
        );
        return (
          <div className="row newcol" key={lane.id}>
            <Flag
              style={{ color: priorityColors[lane.color] }}
              fill="currentColor"
            />
            <input
              required
              maxLength="55"
              aria-label={"Carril " + (i + 1)}
              placeholder="Nombre del carril"
              value={lane.name}
              onChange={(e) =>
                set(
                  lanes.map((x) =>
                    x === lane ? { ...lane, name: e.target.value } : x,
                  ),
                )
              }
            />
            <Icon
              label="Subir prioridad"
              disabled={!i}
              onClick={() => shift(i, -1)}
            >
              <ArrowUp />
            </Icon>
            <Icon
              label="Bajar prioridad"
              disabled={i === lanes.length - 1}
              onClick={() => shift(i, 1)}
            >
              <ArrowDown />
            </Icon>
            <Icon
              label={
                used
                  ? "Mueve las tarjetas antes de quitar este carril"
                  : "Quitar carril"
              }
              disabled={used || lanes.length === 1}
              onClick={() => set(lanes.filter((x) => x !== lane))}
            >
              <X />
            </Icon>
          </div>
        );
      })}
      <button
        type="button"
        className="link"
        onClick={() => {
          set([...lanes, { id: uid(), name: "", color: lanes.length % 8 }]);
          requestAnimationFrame(() =>
            root.current?.querySelector(".newcol:last-of-type input")?.focus(),
          );
        }}
      >
        <Plus />
        Añadir carril
      </button>
    </div>
  );
}
function validLanes(lanes) {
  return (
    lanes.every((l) => l.name.trim()) &&
    new Set(lanes.map((l) => fold(l.name))).size === lanes.length
  );
}
const cleanLanes = (lanes) => lanes.map((x) => ({ ...x, name: x.name.trim() }));
function ManageLanes({ board, save, close }) {
  const [lanes, set] = state(board.lanes),
    [error, err] = state("");
  return (
    <Dialog title="Carriles de prioridad" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!validLanes(lanes))
            return err("Escribe un nombre distinto para cada carril.");
          save(cleanLanes(lanes));
        }}
      >
        <LaneEditor lanes={lanes} set={set} board={board} />
        {error && <p className="error">{error}</p>}
        <Actions close={close} submit="Guardar cambios" />
      </form>
    </Dialog>
  );
}
function NewBoard({ data, save, close }) {
  const [type, setType] = state("PRIMARY"),
    [jira, setJira] = state("");
  const [lanes, setLanes] = state(defaultLanes);
  const [name, set] = state(""),
    [columns, change] = state(() =>
      ["Pendiente", "En proceso", "Completado"].map((name, i) => ({
        id: uid(),
        name,
        color: [0, 1, 4][i],
        cards: [],
      })),
    ),
    [error, err] = state("");
  const container = ref();
  function shift(i, step) {
    const next = [...columns];
    next.splice(i + step, 0, ...next.splice(i, 1));
    change(next);
  }
  return (
    <Dialog title="Nuevo tablero" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!validLanes(lanes))
            return err("Usa nombres distintos para los carriles.");
          if (!name.trim() || columns.some((c) => !c.name.trim()))
            return err("Completa todos los nombres.");
          if (data.boards.some((b) => fold(b.name) === fold(name)))
            return err("Ese tablero ya existe.");
          if (new Set(columns.map((c) => fold(c.name))).size < columns.length)
            return err("Usa nombres distintos para las columnas.");
          save({
            name: name.trim(),
            type,
            jira: jira.trim().toUpperCase() || null,
            id: uid(),
            lanes: cleanLanes(lanes),
            columns: columns.map((c) => ({ ...c, name: c.name.trim() })),
          });
        }}
      >
        <label>
          Nombre del tablero
          <input
            data-focus
            required
            value={name}
            maxLength="90"
            placeholder="Ej. Proyectos de diseño"
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <BoardFields
          type={type}
          jira={jira}
          onJira={(e) => setJira(e.target.value)}
          onType={(e) => {
            setType(e.target.value);
            if (e.target.value === "SECONDARY")
              change(
                ["Por iniciar", "En desarrollo", "Bloqueado", "Terminado"].map(
                  (name, i) => ({
                    id: uid(),
                    name,
                    color: i,
                    cards: [],
                    stageType: ["BACKLOG", "IN_PROGRESS", "BLOCKED", "DONE"][i],
                  }),
                ),
              );
          }}
        />
        <div className="label">Columnas</div>
        <div ref={container}>
          {columns.map((c, i) => (
            <div className="row newcol" key={c.id}>
              <i className="dot" style={{ background: colors[c.color] }} />
              <input
                aria-label={"Columna " + (i + 1)}
                value={c.name}
                required
                maxLength="65"
                onChange={(e) =>
                  change(
                    columns.map((x) =>
                      x === c ? { ...x, name: e.target.value } : x,
                    ),
                  )
                }
                placeholder="Nombre de la columna"
              />
              <Icon label="Subir" disabled={!i} onClick={() => shift(i, -1)}>
                <ArrowUp />
              </Icon>
              <Icon
                label="Bajar"
                disabled={i === columns.length - 1}
                onClick={() => shift(i, 1)}
              >
                <ArrowDown />
              </Icon>
              <Icon
                label="Quitar columna"
                disabled={columns.length === 1}
                onClick={() => change(columns.filter((x) => x !== c))}
              >
                <X />
              </Icon>
            </div>
          ))}
        </div>
        {columns.map((c, i) => (
          <div key={c.id}>
            <StageSelect
              label={"Significado de columna " + (i + 1)}
              value={c.stageType || "OTHER"}
              onChange={(e) =>
                change(
                  columns.map((x) =>
                    x.id === c.id
                      ? {
                          ...x,
                          stageType: e.target.value,
                          allowVirtualAssignees:
                            e.target.value === "IN_PROGRESS"
                              ? false
                              : !!x.allowVirtualAssignees,
                        }
                      : x,
                  ),
                )
              }
            />
            <label className="checkrow">
              <input
                type="checkbox"
                aria-label={"Permitir virtuales en columna " + (i + 1)}
                checked={!!c.allowVirtualAssignees}
                disabled={c.stageType === "IN_PROGRESS"}
                onChange={(e) =>
                  change(
                    columns.map((x) =>
                      x.id === c.id
                        ? { ...x, allowVirtualAssignees: e.target.checked }
                        : x,
                    ),
                  )
                }
              />
              Permitir responsables virtuales
            </label>
          </div>
        ))}
        <button
          type="button"
          className="link"
          onClick={() => {
            change([
              ...columns,
              { id: uid(), name: "", cards: [], color: columns.length % 8 },
            ]);
            requestAnimationFrame(() =>
              container.current
                ?.querySelector(".newcol:last-child input")
                ?.focus(),
            );
          }}
        >
          <Plus />
          Añadir columna
        </button>
        <h3 className="prioritysubtitle">Carriles de prioridad</h3>
        <LaneEditor lanes={lanes} set={setLanes} />
        {error && <p className="error">{error}</p>}
        <Actions close={close} submit="Crear tablero" />
      </form>
    </Dialog>
  );
}
function Picker({ type, list, selected, add, allowCreate = true }) {
  const [q, set] = state(""),
    [open, show] = state(false);
  const available = list
    .filter((x) => !selected.includes(x.id) && findIn(x.name, q))
    .sort(byName);
  const existing = list.find((x) => fold(x.name) === fold(q));
  const create = allowCreate && !!q.trim() && !existing;
  function pick(item) {
    add(item || { id: uid(), name: q.trim(), color: list.length % 8 }, !item);
    set("");
    show(false);
  }
  return (
    <div
      className="picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) show(false);
      }}
    >
      <div
        className="pick-input"
        onClick={(e) => {
          e.currentTarget.querySelector("input").focus();
          show(true);
        }}
      >
        {type === "people" ? <UserRoundPlus /> : <Building2 />}
        <input
          maxLength="90"
          autoComplete="off"
          aria-label={"Añadir " + nouns[type]}
          placeholder={"Buscar o crear " + nouns[type] + "…"}
          value={q}
          onFocus={() => show(true)}
          onClick={() => show(true)}
          onChange={(e) => {
            set(e.target.value);
            show(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && open) {
              e.stopPropagation();
              e.preventDefault();
              show(false);
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (create) pick();
              else if (available.length)
                pick(available.find((x) => x === existing) || available[0]);
            }
          }}
        />
        <ChevronDown />
      </div>
      {open && (
        <div className="choices" onMouseDown={(e) => e.preventDefault()}>
          {create && (
            <button type="button" className="link" onClick={() => pick()}>
              <Plus />
              Crear «{q.trim()}»
            </button>
          )}
          {available.map((x) => (
            <button type="button" key={x.id} onClick={() => pick(x)}>
              {type === "people" ? <Avatar p={x} /> : <Tag c={x} />}
              {type === "people" ? x.name : ""}
              {x.kind === "VIRTUAL" && (
                <span className="virtual-badge">Virtual</span>
              )}
            </button>
          ))}
          {!create && !available.length && (
            <small>
              {q
                ? "Ya se agregó a la tarjeta."
                : "Escribe un nombre para crearlo."}
            </small>
          )}
        </div>
      )}
    </div>
  );
}
function CardForm({
  data,
  board,
  col,
  card,
  close,
  save,
  remove,
  filters,
  initialLane,
}) {
  const [timeline, showTimeline] = state(false);
  const [jira, setJira] = state(card?.jira || "");
  const [totalHours, estimate] = state(
    String(card?.totalHours ?? "").replace(".", ","),
  );
  const [lane, setLane] = state(
    card?.lane || initialLane || filters.lane || board.lanes.at(-1).id,
  );
  const [name, set] = state(card?.name || ""),
    [desc, describe] = state(card?.desc || ""),
    [column, move] = state(col.id);
  const [links, assign] = state(
      card?.links.map((l) => ({
        ...l,
        hours: String(l.hours ?? "").replace(".", ","),
      })) || (filters.people ? [{ id: filters.people, date: "" }] : []),
    ),
    [clients, attach] = state(
      card?.clients || (filters.clients ? [filters.clients] : []),
    ),
    [added, create] = state({ people: [], clients: [] }),
    [error, err] = state("");
  const split = distribution(totalHours, links);
  const people = data.people.concat(added.people),
    companies = data.clients.concat(added.clients);
  const kindOf = (link) => byId(people, link.id)?.kind || link.kind || "REAL";
  const virtualAssignments = links.some((l) => kindOf(l) === "VIRTUAL");
  const targetColumn = board.columns.find((c) => c.id === column);
  const acceptsVirtual =
    targetColumn?.allowVirtualAssignees &&
    targetColumn?.stageType !== "IN_PROGRESS";
  function add(type, x, isNew) {
    if (type === "people") {
      const kind = x.kind || "REAL";
      if (links.length && links.some((l) => kindOf(l) !== kind))
        return err(
          "Retira los responsables actuales antes de cambiar entre reales y virtuales.",
        );
      if (kind === "VIRTUAL" && !acceptsVirtual)
        return err("Esta columna no admite responsables virtuales.");
    }
    if (isNew) create({ ...added, [type]: [...added[type], x] });
    if (type === "people") assign([...links, { id: x.id, date: "" }]);
    else attach([...clients, x.id]);
    err("");
  }
  return (
    <Dialog
      wide
      title={card ? "Editar tarjeta" : "Nueva tarjeta"}
      close={close}
    >
      {card && (
        <div className="timebuttons row">
          <button
            type="button"
            aria-pressed={!timeline}
            onClick={() => showTimeline(false)}
          >
            <SquarePen />
            Detalles
          </button>
          <button
            type="button"
            aria-pressed={timeline}
            onClick={() => showTimeline(true)}
          >
            <History />
            Línea de tiempo
          </button>
        </div>
      )}
      {timeline && <Timeline card={card} />}
      <form
        hidden={timeline}
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return err("Escribe el nombre de la tarjeta.");

          if (split.error) return;
          if (
            links.some((l) => kindOf(l) === "VIRTUAL") &&
            links.some((l) => kindOf(l) !== "VIRTUAL")
          )
            return err("No se pueden mezclar responsables reales y virtuales.");
          if (
            virtualAssignments &&
            !acceptsVirtual &&
            (!card || (card.columnId || col.id) === column)
          )
            return err(
              "Esta columna no admite responsables virtuales. Retíralos para guardar.",
            );
          save(
            {
              id: card?.id || uid(),
              name: name.trim(),
              desc: desc.trim(),
              jira: jira.trim(),
              lane,
              totalHours: split.total == null ? null : split.total / 100,
              links: links.map((l, i) => ({
                ...l,
                kind: kindOf(l),
                hours:
                  kindOf(l) === "VIRTUAL" || split.parts[i] == null
                    ? null
                    : split.parts[i] / 100,
              })),
              clients,
            },
            column,
            {
              people: added.people.filter((x) => byId(links, x.id)),
              clients: added.clients.filter((x) => clients.includes(x.id)),
            },
          );
        }}
      >
        <div className="formpair namehours">
          <label>
            Nombre de la tarjeta
            <input
              required
              data-focus
              maxLength="160"
              placeholder="Ej. Factura #1234"
              value={name}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <label>
            Complejidad (horas)
            <input
              aria-label="Complejidad (horas)"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Sin estimar"
              value={totalHours}
              onChange={(e) => estimate(e.target.value)}
            />
          </label>
        </div>
        <label>
          JIRA
          <input
            aria-label="JIRA"
            maxLength={80}
            value={jira}
            onChange={(e) => setJira(e.target.value)}
            placeholder="Ej. PROY-123 (opcional)"
          />
        </label>
        <div className="formpair cardlocation">
          <label>
            Columna
            <select
              aria-label="Columna"
              value={column}
              onChange={(e) => move(e.target.value)}
            >
              {board.columns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Prioridad
            <select
              aria-label="Prioridad"
              value={lane}
              onChange={(e) => setLane(e.target.value)}
            >
              {board.lanes.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Descripción
          <textarea
            aria-label="Descripción"
            rows="2"
            value={desc}
            placeholder="Añade los detalles de la tarea…"
            onChange={(e) => describe(e.target.value)}
          />
        </label>
        <div className="label">Clientes</div>
        {clients.length > 0 && (
          <div className="row tags">
            {clients.map((id) => (
              <span className="row selected" key={id}>
                <Tag c={byId(companies, id)} />
                <Icon
                  label="Quitar cliente"
                  onClick={() => attach(clients.filter((v) => v !== id))}
                >
                  <X />
                </Icon>
              </span>
            ))}
          </div>
        )}
        <Picker
          type="clients"
          list={companies}
          selected={clients}
          add={(...args) => add("clients", ...args)}
        />
        <div className="row allocationtitle">
          <strong>Responsables</strong>
          {!virtualAssignments &&
            split.total > 0 &&
            Number.isFinite(split.used) && (
              <span
                className={
                  split.error ? "over" : split.remaining === 0 ? "full" : ""
                }
                aria-live="polite"
              >
                {hoursText(split.used / 100)} de {hoursText(split.total / 100)}{" "}
                ·{" "}
                {split.remaining === 0
                  ? "100 % asignado"
                  : split.remaining > 0
                    ? hoursText(split.remaining / 100) + " sin asignar"
                    : "Exceso de " + hoursText(-split.remaining / 100)}
              </span>
            )}
        </div>
        {virtualAssignments && (
          <p className="notice">
            Responsables virtuales · sin horas ni porcentaje. Define un
            compromiso por equipo para esta etapa.
          </p>
        )}
        {virtualAssignments && !acceptsVirtual && (
          <p className="warning" role="status">
            El destino no admite virtuales. Para mover la tarjeta tendrás que
            confirmar que se retiren.
          </p>
        )}
        {!virtualAssignments && split.total > 0 && (
          <div className="allocationbar" aria-hidden="true">
            {split.parts.map((v, i) =>
              v > 0 ? (
                <i
                  key={links[i].id}
                  style={{
                    width: (v / split.total) * 100 + "%",
                    background: colors[i % colors.length],
                  }}
                />
              ) : null,
            )}
          </div>
        )}
        {links.length > 0 && (
          <div className="assigngrid assignhead">
            <span>Nombre</span>
            <span>Horas</span>
            <span>Porcentaje</span>
            <span>Fecha de compromiso</span>
          </div>
        )}
        {links.map((l, i) => {
          const p = byId(people, l.id);
          return (
            <div className="assigned assigngrid" key={l.id}>
              <div className="assignee row">
                <Avatar p={p} />
                <span>{p.name}</span>
              </div>
              <div className="personinput">
                {p.kind === "VIRTUAL" ? (
                  <span className="muted">No aplica</span>
                ) : (
                  <input
                    aria-label={"Horas de " + p.name}
                    className="personhours"
                    placeholder="Horas"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={l.hours ?? ""}
                    onChange={(e) =>
                      assign(
                        links.map((x) =>
                          x === l ? { ...l, hours: e.target.value } : x,
                        ),
                      )
                    }
                  />
                )}
              </div>
              <output className="share" aria-label={"Porcentaje de " + p.name}>
                {split.total > 0 && split.parts[i] != null && (
                  <i
                    className="dot"
                    style={{ background: colors[i % colors.length] }}
                  />
                )}
                {p.kind === "VIRTUAL"
                  ? "No aplica"
                  : percentage(split.parts[i], split.total)}
              </output>
              <input
                aria-label={"Fecha de compromiso de " + p.name}
                type="date"
                min="0001-01-01"
                max="9999-12-31"
                value={l.date}
                onChange={(e) =>
                  assign(
                    links.map((x) =>
                      x === l ? { ...l, date: e.target.value } : x,
                    ),
                  )
                }
              />
              <Icon
                label={"Quitar a " + p.name}
                onClick={() => assign(links.filter((x) => x !== l))}
              >
                <X />
              </Icon>
            </div>
          );
        })}
        {split.error && (
          <div role="alert" className="error spliterror">
            {split.error}
          </div>
        )}
        <Picker
          type="people"
          list={people.filter(
            (p) =>
              !p.archivedAt &&
              (p.kind !== "VIRTUAL" || acceptsVirtual) &&
              (!links.length || (p.kind || "REAL") === kindOf(links[0])),
          )}
          allowCreate={!virtualAssignments}
          selected={links.map((x) => x.id)}
          add={(...args) => add("people", ...args)}
        />
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <Actions
          close={close}
          remove={card ? remove : null}
          submit={card ? "Guardar cambios" : "Crear tarjeta"}
        />
      </form>
    </Dialog>
  );
}
function Summary({
  card,
  data,
  blue = false,
  dense = false,
  person = "",
  dateFilter = "",
  onClick,
  onPointerDown,
}) {
  const links = card.links.slice().sort((a, b) => a.date.localeCompare(b.date));
  const pendingLinks = links.filter((l) => !l.completedAt);
  const date =
    (
      byId(pendingLinks, person) ||
      pendingLinks.find((l) => dueMatches(l.date, dateFilter)) ||
      pendingLinks[0]
    )?.date || "";
  const late = !!date && date < iso(),
    today = date === iso();
  const viewed = byId(links, person);
  const tip = links
    .map(
      (l) =>
        byId(data.people, l.id).name +
        " · " +
        dateLabel(l.date, true) +
        (card.totalHours ? " · " + shareLabel(l, card.totalHours) : ""),
    )
    .join("\n");
  return (
    <button
      className={cx("card", blue && "blue-card", dense && "dense-card")}
      data-card={card.id}
      onClick={onClick}
      onPointerDown={onPointerDown}
    >
      <div className="row between cardtop">
        <div className="row tags">
          {card.clients.slice(0, 2).map((id) => (
            <Tag key={id} c={byId(data.clients, id)} />
          ))}
          {card.clients.length > 2 && <small>+{card.clients.length - 2}</small>}
        </div>
        {onPointerDown && (
          <span className="handle" title="Arrastrar tarjeta">
            <GripVertical />
          </span>
        )}
      </div>
      {card.jira && <strong className="cardjira" title={card.jira}>{card.jira}</strong>}
      <div className="row tasktitle">
        <h3 title={dense ? card.name : undefined}>{card.name}</h3>
        {!dense && card.totalHours && (
          <span
            className="taskhours"
            title={
              "Complejidad total · " + hoursText(card.totalHours) + "\n" + tip
            }
          >
            {hoursText(card.totalHours)}
          </span>
        )}
      </div>
      {!dense && viewed && card.totalHours && (
        <div className="filteredhours">
          {shareLabel(viewed, card.totalHours)}
        </div>
      )}
      {!dense && card.desc && <p>{card.desc}</p>}
      {!dense && <Age card={card} />}
      {links.some((l) => l.kind === "VIRTUAL") && (
        <div className="external-owners" title={tip}>
          Virtual ·{" "}
          {links
            .filter((l) => l.kind === "VIRTUAL")
            .map((l) => byId(data.people, l.id)?.name || "Equipo externo")
            .join(", ")}
        </div>
      )}
      <div className="row between cardfoot" title={tip}>
        <span className={cx("due", today && "today", late && "late")}>
          <CalendarDays />
          {!date
            ? "Fecha pendiente"
            : today
              ? "Hoy"
              : dateLabel(date, date.slice(0, 4) !== iso().slice(0, 4))}
        </span>
        <div className="avatars row">
          {links.slice(0, 3).map((l) => (
            <Avatar p={byId(data.people, l.id)} key={l.id} />
          ))}
          {links.length > 3 && (
            <span className="avatar tone7">+{links.length - 3}</span>
          )}
        </div>
      </div>
    </button>
  );
}
function Directory({ type, data, edit, view, close }) {
  const [q, set] = state("");
  const all = allCards(data);
  const items = data[type].filter((x) => findIn(x.name, q)).sort(byName);
  return (
    <Dialog title={labelOf(type)} close={close} wide>
      <div className="row directorybar">
        <SearchBox
          value={q}
          set={set}
          placeholder={"Buscar " + nouns[type] + "…"}
        />
        <button className="btn primary" onClick={() => edit()}>
          <Plus />
          Nuevo {nouns[type]}
        </button>
      </div>
      <p className="muted">
        Selecciona un {nouns[type]} para ver sus tarjetas de todos los tableros.
      </p>
      <div className="list">
        {items.map((item) => {
          const count = all.filter(({ card }) =>
            related(card, type, item.id),
          ).length;
          return (
            <div className="row diritem" key={item.id}>
              <button onClick={() => view(item)} className="row">
                {type === "people" ? (
                  <Avatar p={item} />
                ) : (
                  <span className={"square tone" + item.color}>
                    <Building2 />
                  </span>
                )}
                <b>{item.name}</b>
                <small>
                  {count} {count === 1 ? "tarjeta" : "tarjetas"}
                </small>
                <ChevronRight />
              </button>
              <Icon label={"Editar " + item.name} onClick={() => edit(item)}>
                <Pencil />
              </Icon>
            </div>
          );
        })}
        {!items.length && (
          <p className="muted">
            {q
              ? "Sin resultados."
              : "Aún no hay " + labelOf(type).toLowerCase() + "."}
          </p>
        )}
      </div>
    </Dialog>
  );
}
function related(card, type, id) {
  return type === "people"
    ? card.links.some((l) => l.id === id)
    : card.clients.includes(id);
}
function Results({ type, item, data, back, close, edit, go }) {
  const rows = allCards(data).filter(({ card }) =>
    related(card, type, item.id),
  );
  return (
    <Dialog title={item.name} wide close={close}>
      <div className="row between">
        <button className="link" onClick={back}>
          <ArrowLeft />
          {labelOf(type)}
        </button>
        <small>
          {rows.length} {rows.length === 1 ? "tarjeta" : "tarjetas"} en todos
          los tableros
        </small>
      </div>
      {data.boards.map((b) => {
        const results = rows.filter((x) => x.board === b);
        if (!results.length) return null;
        return (
          <section className="results" key={b.id}>
            <button className="row resulttitle" onClick={() => go(b.id)}>
              <Columns3 />
              {b.name}
              <ChevronRight />
            </button>
            {results.map(({ card, col }) => (
              <div key={card.id} className="resultrow">
                <div className="row">
                  <i
                    className="dot"
                    style={{ background: colors[col.color] }}
                  />
                  {col.name} <span>·</span> <Flag size={14} />
                  {byId(b.lanes, card.lane).name}
                </div>
                <Summary
                  card={card}
                  data={data}
                  person={type === "people" ? item.id : ""}
                  onClick={() => edit(b, col, card)}
                />
              </div>
            ))}
          </section>
        );
      })}
      {!rows.length && (
        <p className="muted">Todavía no hay tarjetas asociadas.</p>
      )}
    </Dialog>
  );
}
let saved = null,
  broken = false;
function load() {
  try {
    saved = localStorage.getItem(key);
    if (saved) return readBackup(saved);
  } catch {
    broken = true;
  }
  return initialData();
}
function App() {
  const [, tick] = state(0);
  effect(() => {
    const refresh = () => tick((x) => x + 1);
    const timer = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const [data, setData] = state(load),
    [menu, show] = state(""),
    [modal, open] = state(null),
    [q, set] = state(""),
    [filters, filter] = state(empty),
    [collapsed, collapse] = state([]),
    [compact, fit] = state(false);
  const [toast, notify] = state(""),
    [warning, warn] = state(
      broken
        ? "No se pudieron cargar tus datos. Guarda una copia antes de cerrar."
        : "",
    ),
    [scroll, indicate] = state({ left: false, right: false });
  const search = ref(),
    panel = ref(),
    timer = ref(),
    file = ref();
  const board = byId(data.boards, data.active);
  const close = () => open(null),
    hide = () => show(""),
    toggle = (id) => show(menu === id ? "" : id);
  function dialog(obj) {
    hide();
    open(obj);
  }
  function say(s) {
    notify(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => notify(""), 2600);
  }
  function persist(next, force = false) {
    try {
      if (!force && (broken || localStorage.getItem(key) !== saved))
        throw Error();
      const raw = JSON.stringify(next);
      localStorage.setItem(key, raw);
      saved = raw;
      broken = false;
      warn("");
    } catch {
      warn(
        "Cambios sin guardar. Descarga una copia antes de cerrar o recargar.",
      );
    }
  }
  function update(fn, msg, after = null) {
    const next = structuredClone(data);
    fn(next, byId(next.boards, next.active));
    recordChanges(next, data);
    persist(next);
    setData(next);
    hide();
    open(after);
    if (msg) say(msg);
  }
  function checkScroll() {
    const el = panel.current;
    if (el)
      indicate({
        left: el.scrollLeft > 2,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
      });
  }
  useLayoutEffect(() => {
    checkScroll();
    window.addEventListener("resize", checkScroll);
    return () => window.removeEventListener("resize", checkScroll);
  }, [board, compact, filters]);
  effect(() => {
    if (!broken && (saved === null || JSON.parse(saved).version !== 4))
      persist(data);
    const onKey = (e) => {
      if (
        e.key === "/" &&
        !document.querySelector("dialog[open]") &&
        !["TEXTAREA", "INPUT", "SELECT"].includes(e.target.tagName)
      ) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    const onStorage = (e) => {
      if (e.key === key && e.newValue !== saved)
        warn(
          "Otra pestaña modificó los datos. Recarga la página antes de seguir o descarga una copia.",
        );
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const reset = () => {
    set("");
    filter(empty);
  };
  const go = (id) => {
    reset();
    update((d) => {
      d.active = id;
    });
    panel.current?.scrollTo(0, 0);
  };
  const directory = (type) => dialog({ kind: "directory", type });
  const editing = (type, item, back = null) =>
    dialog({ kind: "name", type, item, back });
  const cardForm = (col, card, b = board, back = null, initialLane = null) =>
    dialog({ kind: "card", col, card, board: b, back, initialLane });
  const confirm = (title, body, action, submit = "Eliminar") =>
    dialog({ kind: "confirm", title, body, action, submit, back: modal });
  function backup() {
    hide();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    a.download = "Kanvia-" + iso() + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function restore(e) {
    const f = e.target.files[0];
    if (!f) return;
    e.target.value = "";
    try {
      const next = readBackup(await f.text());
      confirm(
        "Restaurar copia",
        "Se reemplazarán todos los datos actuales por los de la copia. Contiene " +
          next.boards.length +
          " tableros y " +
          allCards(next).length +
          " tarjetas.",
        () => {
          persist(next, true);
          setData(next);
          close();
          reset();
          say("Copia cargada");
        },
        "Restaurar",
      );
    } catch {
      dialog({
        kind: "info",
        title: "Archivo no válido",
        body: "Elige una copia JSON de Kanvia. Se conservaron los datos actuales.",
        back: modal,
      });
    }
  }
  function shift(id, by) {
    update((d, b) => {
      const i = b.columns.findIndex((x) => x.id === id);
      b.columns.splice(i + by, 0, ...b.columns.splice(i, 1));
    });
    reveal(id);
  }
  function reveal(id) {
    requestAnimationFrame(() =>
      [...(panel.current?.children || [])]
        .find((el) => el.dataset.head === id)
        ?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
          inline: "nearest",
        }),
    );
  }
  function removeCol(col) {
    if (col.cards.length)
      return dialog({
        kind: "info",
        title: "La columna tiene tarjetas",
        body:
          "Mueve las tarjetas a otra columna antes de eliminar «" +
          col.name +
          "».",
      });
    confirm("Eliminar columna", "¿Quieres eliminar «" + col.name + "»?", () =>
      update((d, b) => {
        b.columns = b.columns.filter((c) => c.id !== col.id);
      }, "Columna eliminada"),
    );
  }
  function matches(t) {
    return (
      (!filters.lane || filters.lane === t.lane) &&
      (!filters.clients || related(t, "clients", filters.clients)) &&
      t.links.some(
        (l) =>
          (!filters.people || l.id === filters.people) &&
          dueMatches(l.date, filters.date),
      ) &&
      (!q.trim() ||
        findIn(
          [
            t.name,
            t.desc,
            ...t.clients.map((id) => byId(data.clients, id).name),
            ...t.links.map((l) => byId(data.people, l.id).name),
          ].join(" "),
          q,
        ))
    );
  }
  const filtered = Object.keys(filters).filter((k) => filters[k]);
  const cols =
    board?.columns.map((c) => ({ ...c, cards: c.cards.filter(matches) })) || [];
  const count = cols.reduce((n, c) => n + c.cards.length, 0);
  effect(() => {
    if (!filtered.length && !q.trim()) return;
    collapse([]);
    requestAnimationFrame(() => {
      const match = panel.current?.querySelector("[data-card]");
      if (match) match.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  }, [filters, q]);
  function modalContent() {
    const m = modal;
    if (!m) return null;
    const back = () => open(m.back || null);
    if (m.kind === "flow")
      return (
        <Dialog large title="Flujo acumulado" close={close}>
          <Flow board={board} now={Date.now()} />
        </Dialog>
      );
    if (m.kind === "lanes")
      return (
        <ManageLanes
          board={board}
          close={close}
          save={(lanes) => {
            if (filters.lane && !byId(lanes, filters.lane))
              filter({ ...filters, lane: "" });
            update((d, b) => {
              b.lanes = lanes;
            }, "Carriles actualizados");
          }}
        />
      );
    if (m.kind === "directory")
      return (
        <Directory
          data={data}
          type={m.type}
          close={close}
          edit={(item) => editing(m.type, item, m)}
          view={(item) =>
            dialog({ kind: "results", type: m.type, item, back: m })
          }
        />
      );
    if (m.kind === "results")
      return (
        <Results
          type={m.type}
          data={data}
          item={m.item}
          close={close}
          back={back}
          edit={(b, c, t) => cardForm(c, t, b, m)}
          go={(id) => {
            go(id);
            filter({ ...empty, [m.type]: m.item.id });
          }}
        />
      );
    if (m.kind === "new")
      return (
        <NewBoard
          close={close}
          data={data}
          save={(b) => {
            reset();
            update((d) => {
              d.boards.push(b);
              d.active = b.id;
            }, "Tablero creado");
          }}
        />
      );
    if (m.kind === "name") {
      const { item, type } = m;
      const list = type === "columns" ? board.columns : data[type];
      const remove =
        item && nouns[type]
          ? () => {
              if (
                allCards(data).some(({ card }) => related(card, type, item.id))
              )
                return dialog({
                  kind: "info",
                  title: "Hay tarjetas asociadas",
                  body:
                    "Quita a " +
                    item.name +
                    " de sus tarjetas antes de eliminar este registro.",
                  back: m.back,
                });
              confirm(
                "Eliminar " + nouns[type],
                "¿Quieres eliminar a " + item.name + "?",
                () => {
                  if (filters[type] === item.id)
                    filter({ ...filters, [type]: "" });
                  update(
                    (d) => {
                      d[type] = d[type].filter((x) => x.id !== item.id);
                    },
                    "Registro eliminado",
                    m.back,
                  );
                },
              );
            }
          : null;
      return (
        <NameForm
          close={back}
          type={type}
          list={list}
          item={item}
          remove={remove}
          save={(x) => {
            update(
              (d, b) => {
                const target = type === "columns" ? b.columns : d[type];
                if (item) Object.assign(byId(target, item.id), x);
                else target.push(type === "columns" ? { ...x, cards: [] } : x);
              },
              item
                ? "Cambios guardados"
                : type === "columns"
                  ? "Columna creada"
                  : "Registro creado",
              m.back,
            );
            if (type === "columns") reveal(x.id);
          }}
        />
      );
    }
    if (m.kind === "card")
      return (
        <CardForm
          filters={filters}
          initialLane={m.initialLane}
          data={data}
          board={m.board}
          col={m.col}
          card={m.card}
          close={back}
          remove={() =>
            confirm(
              "Eliminar tarjeta",
              "¿Quieres eliminar «" + m.card.name + "»?",
              () =>
                update(
                  (d) => {
                    const c = byId(
                      byId(d.boards, m.board.id).columns,
                      m.col.id,
                    );
                    c.cards = c.cards.filter((x) => x.id !== m.card.id);
                  },
                  "Tarjeta eliminada",
                  m.back,
                ),
            )
          }
          save={(card, dest, added) => {
            update(
              (d) => {
                d.people.push(...added.people);
                d.clients.push(...added.clients);
                const b = byId(d.boards, m.board.id);
                if (m.card) {
                  Object.assign(
                    byId(byId(b.columns, m.col.id).cards, m.card.id),
                    card,
                  );
                  if (dest !== m.col.id) moveCard(b, card.id, dest);
                } else byId(b.columns, dest).cards.push(card);
              },
              m.card ? "Cambios guardados" : "Tarjeta creada",
              m.back,
            );
            if (!m.back) {
              if (!m.card && (q || filters.date)) reset();
              collapse(collapsed.filter((id) => id !== card.lane));
              if (filters.lane && filters.lane !== card.lane)
                filter({ ...filters, lane: "" });
              if (
                !m.card &&
                ((filters.people && !byId(card.links, filters.people)) ||
                  (filters.clients && !card.clients.includes(filters.clients)))
              )
                reset();
              if (!m.card || dest !== m.col.id || m.card.lane !== card.lane)
                requestAnimationFrame(() =>
                  [...panel.current.querySelectorAll("[data-card]")]
                    .find((el) => el.dataset.card === card.id)
                    ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
                );
            }
          }}
        />
      );
    if (m.kind === "help")
      return (
        <Dialog title="Ayuda y datos" close={close}>
          <div className="help">
            <h3>Mover tarjetas</h3>
            <p>
              Mueve una tarjeta en horizontal para cambiar de etapa o en
              vertical para cambiar de prioridad. También puedes editar ambos
              campos al abrirla. En pantallas táctiles, arrastra desde los seis
              puntos.
            </p>
            <h3>Fechas de compromiso</h3>
            <p>
              La tarjeta muestra la fecha más próxima. Ábrela para ver todas las
              fechas. Al filtrar por responsable verás su fecha individual.
            </p>
            <h3>Complejidad y reparto</h3>
            <p>
              Indica las horas totales y las de cada responsable. El porcentaje
              se calcula sobre la complejidad. Puedes dejar horas sin asignar.
              Al filtrar por responsable verás su parte en cada tarjeta.
            </p>
            <h3>Seguimiento y flujo</h3>
            <p>
              El reloj muestra los días completos desde la creación y la última
              entrada a la etapa. Abre una tarjeta y pulsa Línea de tiempo para
              ver el acumulado de todas las visitas. Flujo acumulado muestra las
              tarjetas por etapa al cierre de cada día.
            </p>
            <h3>Consultar varios tableros</h3>
            <p>
              Abre Clientes o Responsables y selecciona un nombre para ver todas
              sus tarjetas.
            </p>
            <h3>Almacenamiento local</h3>
            <p>
              Los datos se guardan en este navegador y ubicación, sin
              sincronización. Descarga una copia antes de mover el archivo o
              borrar datos del navegador.
            </p>
            <div className="row">
              <button className="btn" onClick={backup}>
                <Download />
                Descargar copia
              </button>
              <button className="btn" onClick={() => file.current.click()}>
                <Upload />
                Restaurar copia
              </button>
            </div>
          </div>
        </Dialog>
      );
    return (
      <Dialog title={m.title} close={back}>
        <p className="message">{m.body}</p>
        <div className="actions row">
          {m.action && (
            <button className="btn" onClick={back}>
              Cancelar
            </button>
          )}
          <button
            className={cx("btn", m.action ? "red" : "primary")}
            onClick={m.action || back}
          >
            {m.submit || "Entendido"}
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <>
      <header className="row">
        <div className="brand row">
          <svg viewBox="0 0 36 36" width="34" height="34" fill="none">
            <rect width="36" height="36" rx="10" fill="#6651e8" />
            <path
              stroke="white"
              strokeLinecap="round"
              strokeWidth="4.4"
              d="M10 10v12m8-12v16m8-16v7"
            />
          </svg>
          Kanvia
        </div>
        <span className="divider" />
        <nav className="row">
          <div className="navtab">
            <button className="nav active" onClick={() => toggle("boards")}>
              <Columns3 />
              Tableros
              <ChevronDown size={15} />
            </button>
            {menu === "boards" && (
              <Menu close={hide} align="left" className="boards">
                <div className="menutitle">Mis tableros</div>
                {data.boards.map((b) => (
                  <button key={b.id} onClick={() => go(b.id)}>
                    <LayoutDashboard />
                    {b.name}
                    {b.id === data.active && <Check className="checked" />}
                  </button>
                ))}
                <hr />
                <button
                  className="link"
                  onClick={() => dialog({ kind: "new" })}
                >
                  <Plus />
                  Nuevo tablero
                </button>
              </Menu>
            )}
          </div>
          <button className="nav" onClick={() => directory("clients")}>
            <Building2 />
            Clientes
          </button>
          <button className="nav" onClick={() => directory("people")}>
            <Users />
            Responsables
          </button>
        </nav>
        <div className="row rightnav">
          <button
            className="status row"
            onClick={() => dialog({ kind: "help" })}
          >
            {warning ? <CircleAlert /> : <CircleCheck />}
            {warning ? "Sin guardar" : "Guardado local"}
          </button>
          <Icon label="Ayuda y datos" onClick={() => dialog({ kind: "help" })}>
            <CircleHelp />
          </Icon>
          <span className="divider" />
          <button
            className="btn newboard"
            onClick={() => dialog({ kind: "new" })}
          >
            <Plus />
            Nuevo tablero
          </button>
        </div>
      </header>
      {warning && (
        <div className="warning">
          {warning} <button onClick={backup}>Descargar copia</button>
        </div>
      )}
      <input hidden ref={file} type="file" accept=".json" onChange={restore} />
      {board ? (
        <main>
          <div className="toolbar row between">
            <div className="heading row">
              <span className="boardicon">
                {data.boards[0].id === board.id &&
                board.name === "Gestión de pagos" ? (
                  <Wallet />
                ) : (
                  <Columns3 />
                )}
              </span>
              <h1 title={board.name}>{board.name}</h1>
              <div>
                <Icon
                  label="Opciones del tablero"
                  onClick={() => toggle("actions")}
                >
                  <Ellipsis />
                </Icon>
                {menu === "actions" && (
                  <Menu close={hide} align="left">
                    <button onClick={() => editing("boards", board)}>
                      <Pencil />
                      Editar nombre
                    </button>
                    <button onClick={() => editing("columns")}>
                      <Plus />
                      Añadir columna
                    </button>
                    <hr />
                    <button
                      className="danger"
                      onClick={() =>
                        confirm(
                          "Eliminar tablero",
                          "Se eliminará «" +
                            board.name +
                            "» con todas sus columnas y tarjetas. Esta acción no se puede deshacer.",
                          () => {
                            reset();
                            update((d) => {
                              d.boards = d.boards.filter(
                                (b) => b.id !== board.id,
                              );
                              d.active = d.boards[0]?.id || null;
                            }, "Tablero eliminado");
                          },
                        )
                      }
                    >
                      <Trash2 />
                      Eliminar tablero
                    </button>
                  </Menu>
                )}
              </div>
            </div>
            <div className="tools row">
              <button
                className="btn flowopen"
                aria-label="Flujo acumulado"
                title="Flujo acumulado"
                onClick={() => dialog({ kind: "flow" })}
              >
                <ChartArea />
                <span>Flujo acumulado</span>
              </button>
              <SearchBox
                searchRef={search}
                value={q}
                set={set}
                placeholder="Buscar tarjetas…"
              />
              <div>
                <button
                  className={cx("btn filter", filtered.length && "on")}
                  onClick={() => toggle("filter")}
                >
                  <SlidersHorizontal />
                  Filtros{filtered.length > 0 && <b>{filtered.length}</b>}
                </button>
                {menu === "filter" && (
                  <Menu close={hide} className="filtermenu">
                    <div className="row between">
                      <h3>Filtrar tarjetas</h3>
                      <Icon label="Cerrar filtros" onClick={hide}>
                        <X />
                      </Icon>
                    </div>
                    <label>
                      Prioridad
                      <select
                        aria-label="Prioridad"
                        value={filters.lane}
                        onChange={(e) =>
                          filter({ ...filters, lane: e.target.value })
                        }
                      >
                        <option value="">Todas las prioridades</option>
                        {board.lanes.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {["clients", "people", "date"].map((type) => (
                      <label key={type}>
                        {type === "date"
                          ? "Fecha de compromiso"
                          : type === "people"
                            ? "Responsable"
                            : "Cliente"}
                        <select
                          aria-label={
                            type === "date"
                              ? "Fecha de compromiso"
                              : type === "people"
                                ? "Responsable"
                                : "Cliente"
                          }
                          value={filters[type]}
                          onChange={(e) =>
                            filter({ ...filters, [type]: e.target.value })
                          }
                        >
                          <option value="">
                            {type === "date"
                              ? "Todas las fechas"
                              : "Todos los " + labelOf(type).toLowerCase()}
                          </option>
                          {(type === "date"
                            ? dateOptions
                            : data[type]
                                .slice()
                                .sort(byName)
                                .map((x) => [x.id, x.name])
                          ).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                    <div className="row between">
                      <button className="link" onClick={reset}>
                        Limpiar
                      </button>
                      <button className="btn primary" onClick={hide}>
                        Ver {count} {count === 1 ? "tarjeta" : "tarjetas"}
                      </button>
                    </div>
                  </Menu>
                )}
              </div>
              <button
                className="btn primary create"
                onClick={() => cardForm(board.columns[0])}
              >
                <Plus />
                Nueva tarjeta
              </button>
            </div>
          </div>
          {filtered.length > 0 && (
            <div className="row applied">
              {filtered.map((type) => (
                <button
                  key={type}
                  onClick={() => filter({ ...filters, [type]: "" })}
                >
                  {type === "date"
                    ? dateOptions.find((x) => x[0] === filters[type])[1]
                    : byId(
                        type === "lane" ? board.lanes : data[type],
                        filters[type],
                      )?.name}
                  <X />
                </button>
              ))}
              <button className="link" onClick={reset}>
                Limpiar filtros
              </button>
            </div>
          )}
          {!count && (filtered.length > 0 || q.trim()) && (
            <div className="noresults row">
              No hay tarjetas que coincidan.
              <button className="link" onClick={reset}>
                Ver todas
              </button>
            </div>
          )}
          <div
            ref={panel}
            style={{ "--n": cols.length }}
            key={board.id}
            className={cx("panel", compact && "compact")}
            onScroll={checkScroll}
          >
            {cols.map((col, i) => (
              <section key={col.id} data-head={col.id} className="column">
                <div className="coltitle row">
                  <i
                    className="dot"
                    style={{ background: colors[col.color] }}
                  />
                  <h2 title={col.name}>{col.name}</h2>
                  <span className="counter">{col.cards.length}</span>
                  <div className="colmenu">
                    <Icon
                      label={"Opciones de " + col.name}
                      onClick={() => toggle(col.id)}
                    >
                      <Ellipsis />
                    </Icon>
                    {menu === col.id && (
                      <Menu close={hide}>
                        <button onClick={() => editing("columns", col)}>
                          <Pencil />
                          Editar columna
                        </button>
                        <button disabled={!i} onClick={() => shift(col.id, -1)}>
                          <ArrowLeft />
                          Mover a la izquierda
                        </button>
                        <button
                          disabled={i === cols.length - 1}
                          onClick={() => shift(col.id, 1)}
                        >
                          <ArrowRight />
                          Mover a la derecha
                        </button>
                        <hr />
                        <button
                          disabled={cols.length === 1}
                          className="danger"
                          onClick={() => removeCol(col)}
                        >
                          <Trash2 />
                          Eliminar columna
                        </button>
                      </Menu>
                    )}
                  </div>
                </div>
              </section>
            ))}
            {board.lanes
              .filter((l) => !filters.lane || l.id === filters.lane)
              .map((l) => {
                const hidden = collapsed.includes(l.id);
                const slices = cols.map((col) =>
                  col.cards.filter((t) => t.lane === l.id),
                );
                const size = slices.reduce((n, v) => n + v.length, 0);
                return (
                  <section
                    key={l.id}
                    className="band"
                    aria-label={l.name}
                    style={{ "--accent": priorityColors[l.color] }}
                  >
                    <div className="strip">
                      <button
                        className="row priority"
                        aria-expanded={!hidden}
                        onClick={() =>
                          collapse(
                            hidden
                              ? collapsed.filter((x) => x !== l.id)
                              : [...collapsed, l.id],
                          )
                        }
                      >
                        {hidden ? <ChevronRight /> : <ChevronDown />}
                        <Flag fill="currentColor" />
                        <strong title={l.name}>{l.name}</strong>
                        <span className="counter">{size}</span>
                      </button>
                    </div>
                    {!hidden &&
                      cols.map((col, i) => (
                        <div
                          className="lane"
                          key={col.id}
                          data-col={col.id}
                          data-lane={l.id}
                          aria-label={l.name + " · " + col.name}
                        >
                          <div className="cards">
                            {slices[i].map((t) => (
                              <Summary
                                key={t.id}
                                data={data}
                                card={t}
                                person={filters.people}
                                dateFilter={filters.date}
                                onClick={() => cardForm(col, t)}
                                onPointerDown={(e) =>
                                  startDrag(
                                    e,
                                    panel.current,
                                    (id, dest, before, lane) =>
                                      update((d, b) =>
                                        moveCard(b, id, dest, before, lane),
                                      ),
                                  )
                                }
                              />
                            ))}
                          </div>
                          <button
                            className="inlineadd"
                            aria-label={
                              "Añadir tarjeta en " + col.name + ", " + l.name
                            }
                            onClick={() =>
                              cardForm(col, null, board, null, l.id)
                            }
                          >
                            <Plus />
                            Añadir tarjeta
                          </button>
                        </div>
                      ))}
                  </section>
                );
              })}
          </div>
          <footer className="row between">
            <button
              className="link editlanes"
              onClick={() => dialog({ kind: "lanes" })}
            >
              <Rows3 />
              Carriles
            </button>
            <span className="divider" />
            <button className="link addcol" onClick={() => editing("columns")}>
              <Plus />
              Añadir columna
            </button>
            <span className="divider" />
            <span className="totals">
              {cols.length} {cols.length === 1 ? "columna" : "columnas"}
              <i /> {count} {count === 1 ? "tarjeta" : "tarjetas"}
            </span>
            <div className="view row">
              <button
                className="row layout"
                onClick={() => fit(!compact)}
                title={compact ? "Vista normal" : "Vista compacta"}
              >
                {compact ? <Maximize2 /> : <Minimize2 />}
                <span>{compact ? "Vista normal" : "Vista compacta"}</span>
              </button>
              <Icon
                label="Desplazar a la izquierda"
                disabled={!scroll.left}
                onClick={() =>
                  panel.current.scrollBy({
                    left: -panel.current.firstChild.offsetWidth - 16,
                    behavior: "smooth",
                  })
                }
              >
                <ChevronLeft />
              </Icon>
              <Icon
                label="Desplazar a la derecha"
                disabled={!scroll.right}
                onClick={() =>
                  panel.current.scrollBy({
                    left: panel.current.firstChild.offsetWidth + 16,
                    behavior: "smooth",
                  })
                }
              >
                <ChevronRight />
              </Icon>
            </div>
          </footer>
        </main>
      ) : (
        <div className="blank">
          <LayoutDashboard />
          <h2>Crea tu primer tablero</h2>
          <button
            className="btn primary"
            onClick={() => dialog({ kind: "new" })}
          >
            <Plus />
            Nuevo tablero
          </button>
        </div>
      )}
      {modalContent()}
      {toast && (
        <div role="status" className="toast">
          <CircleCheck />
          {toast}
        </div>
      )}
    </>
  );
}
export { Dialog, Icon, NewBoard, CardForm, Summary, NameForm };
if (!globalThis.__KANVIA_ONLINE__)
  createRoot(document.getElementById("root")).render(<App />);
