import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  Columns3,
  Users,
  Building2,
  Bell,
  LogOut,
  Settings,
  Archive,
  ChartArea,
} from "lucide-react";
import { Dialog, NewBoard, CardForm, Summary, NameForm } from "../app";
import { Flow, Timeline } from "../analytics";
import { startDrag } from "../drag";
import { colors } from "../model";
import { hoursText } from "../allocation";
import { DataTable } from "./DataTable";
import { BoardFields, StageSelect, stageLabels } from "./BoardFields";

async function api(path, method = "GET", body) {
  const response = await fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result =
    response.status === 204
      ? null
      : response.headers.get("content-type")?.includes("application/json")
        ? await response.json()
        : { error: await response.text() };
  if (!response.ok)
    throw Object.assign(
      new Error(result.error || "No fue posible completar la operación"),
      { status: response.status, code: result.code },
    );
  return result;
}
const emptyFilters = { people: "", clients: "", date: "", lane: "" };
function App() {
  const [pendingMove, setPendingMove] = useState(null);
  const [user, setUser] = useState(null),
    [data, setData] = useState(null),
    [active, setActive] = useState(""),
    [modal, setModal] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(""),
    [filters, setFilters] = useState(emptyFilters),
    [compact, setCompact] = useState(false),
    [alertList, setAlerts] = useState([]);
  const panel = useRef(),
    pending = useRef(false);
  useEffect(() => {
    if (user && active) localStorage.setItem("kanvia-board-" + user.id, active);
  }, [active, user?.id]);
  const admin = user?.role === "ADMIN";
  const board = data?.boards.find((b) => b.id === active);
  const close = () => setModal(null);
  async function refresh() {
    const snapshot = await api("/snapshot");
    setData(snapshot);
    setActive((id) =>
      snapshot.boards.some((b) => b.id === id)
        ? id
        : (snapshot.boards.some(
            (b) => b.id === localStorage.getItem("kanvia-board-" + user.id),
          )
            ? localStorage.getItem("kanvia-board-" + user.id)
            : snapshot.boards[0]?.id) || "",
    );
  }
  async function run(action) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e.message);
      if (e.status === 401) setUser(null);
      if (e.status === 409) {
        try {
          await refresh();
        } catch (refreshError) {
          setError(refreshError.message);
        }
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    api("/auth/me")
      .then(setUser)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!user || user.mustChangePassword) return;
    refresh().catch((e) => setError(e.message));
    const update = () => {
      if (!document.hidden && !pending.current)
        refresh().catch((e) => {
          setError(e.message);
          if (e.status === 401) setUser(null);
        });
    };
    const timer = setInterval(update, 20000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [user?.id, user?.mustChangePassword]);
  const editable = (card) =>
    admin || card.links.some((l) => l.id === user?.personId);
  function openCard(col, card, lane) {
    setModal({ kind: card ? "detail" : "card", col, card, lane });
  }
  async function move(
    card,
    columnId,
    laneId = card.lane,
    clearAssignees = false,
  ) {
    if (!editable(card)) return;
    await api("/cards/" + card.id + "/move", "POST", {
      columnId,
      version: card.version,
      laneId,
      clearAssignees,
    });
    await refresh();
  }
  function requestMove(card, columnId, laneId = card.lane) {
    if (!editable(card) || (columnId === card.columnId && laneId === card.lane))
      return;
    if (columnId !== card.columnId && card.links.length)
      setPendingMove({ card, columnId, laneId });
    else
      run(async () => {
        await move(card, columnId, laneId);
        close();
      });
  }
  async function save(card, columnId, added, clearAssignees) {
    if (
      modal.card &&
      modal.card.columnId !== columnId &&
      card.links.length &&
      clearAssignees === undefined
    ) {
      setPendingMove({
        card: modal.card,
        columnId,
        laneId: card.lane,
        saveArgs: [card, columnId, added],
      });
      return;
    }
    const identifiers = {};
    for (const type of ["people", "clients"])
      for (const item of added[type]) {
        if (type === "people" && clearAssignees) continue;
        const created = await api("/" + type, "POST", {
          name: item.name,
          color: item.color,
        });
        identifiers[item.id] = created.id;
      }
    const assignments = (clearAssignees ? [] : card.links).map((l) => ({
      personId: identifiers[l.id] || l.id,
      hours: l.hours ?? null,
      dueDate: l.date || null,
    }));
    const payload = {
      name: card.name,
      jira: card.jira || null,
      description: card.desc,
      totalHours: card.totalHours ?? null,
      columnId,
      laneId: card.lane,
      assignments,
      clientIds: card.clients.map((id) => identifiers[id] || id),
    };
    const original = modal.card;
    if (original) payload.version = original.version;
    await api(
      "/boards/" + board.id + "/cards" + (original ? "/" + original.id : ""),
      original ? "PUT" : "POST",
      payload,
    );
    close();
    await refresh();
  }
  function matches(card) {
    return (
      (!query ||
        [card.name, card.desc, card.jira]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase())) &&
      (!filters.people ||
        (filters.people === "__unassigned__"
          ? !card.links.length
          : card.links.some((a) => a.id === filters.people))) &&
      (!filters.clients || card.clients.includes(filters.clients))
    );
  }
  if (!user) return <Auth run={run} error={error} busy={busy} done={setUser} />;
  if (user.mustChangePassword)
    return (
      <Password
        run={run}
        error={error}
        busy={busy}
        done={() => setUser(null)}
      />
    );
  return (
    <div className="online">
      <header className="row">
        <strong className="brand">Kanvia</strong>
        <select
          aria-label="Tablero"
          value={active}
          onChange={(e) => setActive(e.target.value)}
        >
          <option value="">Seleccionar tablero</option>
          {data?.boards.map((b) => (
            <option value={b.id} key={b.id}>
              {b.name} · {b.type === "SECONDARY" ? "Secundario" : "Principal"}
              {b.jira ? " · " + b.jira : ""}
            </option>
          ))}
        </select>
        {admin && (
          <button
            disabled={!data}
            className="btn"
            onClick={() => setModal({ kind: "new" })}
          >
            <Plus />
            Tablero
          </button>
        )}
        <button
          className="nav"
          onClick={() => setModal({ kind: "directory", type: "people" })}
        >
          <Users />
          Responsables
        </button>
        <button
          className="nav"
          onClick={() => setModal({ kind: "directory", type: "clients" })}
        >
          <Building2 />
          Clientes
        </button>
        <span className="push" />
        {admin && (
          <>
            <button
              className="icon"
              aria-label="Alertas"
              onClick={() =>
                run(async () => {
                  setAlerts(await api("/alerts"));
                  setModal({ kind: "alerts" });
                })
              }
            >
              <Bell />
            </button>
            <button
              className="icon"
              aria-label="Administración"
              onClick={() => setModal({ kind: "admin" })}
            >
              <Settings />
            </button>
            <button
              className="icon"
              aria-label="Archivo"
              onClick={() => setModal({ kind: "archive" })}
            >
              <Archive />
            </button>
          </>
        )}
        <small>{user.name}</small>
        <button
          className="icon"
          aria-label="Cerrar sesión"
          onClick={() =>
            run(async () => {
              await api("/auth/logout", "POST");
              setUser(null);
              setData(null);
            })
          }
        >
          <LogOut />
        </button>
      </header>
      {error && (
        <div className="warning" role="alert">
          {error}
          <button onClick={() => setError("")}>Cerrar</button>
        </div>
      )}
      {busy && (
        <div role="status" className="saving">
          Guardando…
        </div>
      )}
      {board ? (
        <main>
          <div className="toolbar row between">
            <h1>{board.name}</h1>
            <span className="board-badge">
              {board.type === "SECONDARY" ? "Secundario" : "Principal"}
              {board.jira && <strong> · {board.jira}</strong>}
            </span>
            <div className="row tools">
              <input
                aria-label="Buscar tarjetas"
                placeholder="Buscar tarjetas…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select
                aria-label="Filtrar responsable"
                value={filters.people}
                onChange={(e) =>
                  setFilters({ ...filters, people: e.target.value })
                }
              >
                <option value="">Todos los responsables</option>
                <option value="__unassigned__">Tarjetas sin responsable</option>
                {data.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar cliente"
                value={filters.clients}
                onChange={(e) =>
                  setFilters({ ...filters, clients: e.target.value })
                }
              >
                <option value="">Todos los clientes</option>
                {data.clients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                className="btn"
                onClick={() => setModal({ kind: "flow" })}
              >
                <ChartArea />
                Flujo
              </button>
              <button className="btn" onClick={() => setCompact(!compact)}>
                {compact ? "Vista normal" : "Vista compacta"}
              </button>
              {admin && board.type === "SECONDARY" && (
                <button
                  className="btn"
                  onClick={() => setModal({ kind: "project-analysis" })}
                >
                  Analizar proyecto
                </button>
              )}
              {admin && (
                <button
                  className="btn primary"
                  onClick={() =>
                    openCard(board.columns[0], null, board.lanes.at(-1).id)
                  }
                >
                  <Plus />
                  Tarjeta
                </button>
              )}
            </div>
          </div>
          {board.type === "SECONDARY" && board.jira && (
            <section
              className="project-relations"
              aria-label="Actividad general relacionada"
            >
              <strong>JIRA {board.jira}</strong>
              {data.boards
                .filter((b) => b.type !== "SECONDARY")
                .flatMap((b) =>
                  b.allCards
                    .filter(
                      (c) =>
                        !c.archivedAt &&
                        c.jira?.trim().toUpperCase() ===
                          board.jira.trim().toUpperCase(),
                    )
                    .map((c) => (
                      <button
                        key={c.id}
                        className="btn"
                        onClick={() => {
                          setActive(b.id);
                          setModal({
                            kind: "detail",
                            card: c,
                            col: b.columns.find((x) => x.id === c.columnId),
                          });
                          setFilters(emptyFilters);
                          setQuery("");
                        }}
                      >
                        Actividad general: {c.name} · {b.name}
                      </button>
                    )),
                )}
            </section>
          )}
          <div
            ref={panel}
            className={"panel " + (compact ? "compact" : "")}
            style={{ "--n": board.columns.length }}
          >
            {board.columns.map((c) => (
              <section
                className={
                  "column " +
                  (c.wipLimit != null && c.cards.length > c.wipLimit
                    ? "overloaded"
                    : "")
                }
                key={c.id}
              >
                <div className="coltitle row">
                  <i className="dot" style={{ background: colors[c.color] }} />
                  <h2>{c.name}</h2>
                  <span className="counter">
                    {c.cards.length}
                    {c.wipLimit != null ? "/" + c.wipLimit : ""}
                  </span>
                  {admin && (
                    <button
                      className="icon"
                      aria-label={"Configurar " + c.name}
                      onClick={() => setModal({ kind: "column", col: c })}
                    >
                      ⋯
                    </button>
                  )}
                </div>
              </section>
            ))}
            {board.lanes.map((l) => (
              <section className="band" key={l.id}>
                <div className="strip">
                  <strong className="priority row">{l.name}</strong>
                </div>
                {board.columns.map((c) => (
                  <div
                    className="lane"
                    data-col={c.id}
                    data-lane={l.id}
                    key={c.id}
                  >
                    <div className="cards">
                      {c.cards
                        .filter((t) => t.lane === l.id && matches(t))
                        .map((t) => (
                          <Summary
                            key={t.id}
                            card={t}
                            data={data}
                            person={filters.people}
                            onClick={() => openCard(c, t)}
                            onPointerDown={
                              editable(t)
                                ? (e) =>
                                    startDrag(
                                      e,
                                      panel.current,
                                      (id, columnId, before, laneId) =>
                                        requestMove(t, columnId, laneId),
                                    )
                                : undefined
                            }
                          />
                        ))}
                    </div>
                    {admin && (
                      <button
                        className="inlineadd"
                        onClick={() => openCard(c, null, l.id)}
                      >
                        <Plus />
                        Añadir tarjeta
                      </button>
                    )}
                  </div>
                ))}
              </section>
            ))}
          </div>
          <footer className="row">
            {admin && (
              <>
                <button
                  className="link"
                  onClick={() =>
                    setModal({ kind: "structure", type: "columns" })
                  }
                >
                  <Plus />
                  Columna
                </button>
                <button
                  className="link"
                  onClick={() => setModal({ kind: "structure", type: "lanes" })}
                >
                  <Plus />
                  Carril
                </button>
                <button
                  className="link"
                  onClick={() => setModal({ kind: "boardsettings" })}
                >
                  Configurar tablero
                </button>
              </>
            )}
            <small>Las fechas se definen por etapa</small>
          </footer>
        </main>
      ) : (
        <div className="blank">
          <Columns3 />
          <h2>{data ? "Crea el primer tablero" : "Cargando tableros…"}</h2>
        </div>
      )}
      {modal?.kind === "new" && (
        <NewBoard
          data={data || { boards: [] }}
          close={close}
          save={(b) =>
            run(async () => {
              const result = await api("/boards", "POST", {
                name: b.name,
                type: b.type,
                jira: b.jira,
                columns: b.columns.map((c) => ({
                  name: c.name,
                  stageType: c.stageType || "OTHER",
                })),
                lanes: b.lanes.map((l) => l.name),
              });
              await refresh();
              setActive(result.id);
              close();
            })
          }
        />
      )}
      {modal?.kind === "card" && (
        <CardForm
          data={data}
          board={board}
          col={modal.col}
          card={modal.card}
          filters={emptyFilters}
          initialLane={modal.lane}
          close={close}
          save={(...args) => run(() => save(...args))}
          remove={() =>
            run(async () => {
              await api("/cards/" + modal.card.id + "/archive", "POST", {
                version: modal.card.version,
                archived: true,
              });
              close();
              await refresh();
            })
          }
        />
      )}
      {modal?.kind === "detail" && (
        <Detail
          card={modal.card}
          col={modal.col}
          board={board}
          people={data.people}
          editable={editable(modal.card)}
          admin={admin}
          run={run}
          close={close}
          refresh={refresh}
          onEdit={(personId) =>
            setModal({
              kind: "card",
              col: modal.col,
              card:
                typeof personId === "string"
                  ? {
                      ...modal.card,
                      links: [
                        {
                          id: personId,
                          date: "",
                          hours: modal.card.totalHours,
                        },
                      ],
                    }
                  : modal.card,
            })
          }
          onMove={requestMove}
          relatedBoards={data.boards.filter(
            (b) =>
              b.id !== board.id &&
              b.type === "SECONDARY" &&
              b.jira &&
              b.jira.trim().toUpperCase() ===
                (modal.card.jira || "").trim().toUpperCase(),
          )}
          goBoard={(id) => {
            setActive(id);
            setFilters(emptyFilters);
            setQuery("");
            close();
          }}
        />
      )}
      {modal?.kind === "flow" && (
        <Dialog large title="Flujo acumulado" close={close}>
          <Flow board={board} now={Date.now()} />
        </Dialog>
      )}
      {modal?.kind === "project-analysis" && (
        <ProjectAnalysis board={board} run={run} close={close} />
      )}
      {pendingMove && (
        <Dialog
          title="Responsables al cambiar de etapa"
          close={() => setPendingMove(null)}
        >
          <p>
            Vas a mover <strong>{pendingMove.card.name}</strong> a{" "}
            <strong>
              {board.columns.find((c) => c.id === pendingMove.columnId)?.name}
            </strong>
            . ¿Quieres limpiar los responsables?
          </p>
          <p>
            Las fechas y cumplimientos quedan pendientes de definir para la
            nueva etapa. El historial conserva la asignación anterior.
          </p>
          <div className="actions move-actions">
            {[
              [true, "Sí, limpiar responsables"],
              [false, "No, conservar responsables"],
            ].map(([clear, label]) => (
              <button
                key={label}
                className={"btn " + (clear ? "clear-assignees" : "keep-assignees")}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (pendingMove.saveArgs)
                      await save(...pendingMove.saveArgs, clear);
                    else
                      await move(
                        pendingMove.card,
                        pendingMove.columnId,
                        pendingMove.laneId,
                        clear,
                      );
                    setPendingMove(null);
                    close();
                  })
                }
              >
                {label}
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {modal?.kind === "directory" && (
        <Directory
          type={modal.type}
          data={data}
          admin={admin}
          run={run}
          close={close}
          refresh={refresh}
          select={(card) => {
            const b = data.boards.find((b) =>
              b.allCards.some((t) => t.id === card.id),
            );
            setActive(b.id);
            setModal({
              kind: "detail",
              card,
              col: b.columns.find((c) => c.id === card.columnId),
            });
          }}
        />
      )}
      {modal?.kind === "admin" && (
        <Administration run={run} close={close} refresh={refresh} data={data} />
      )}
      {modal?.kind === "archive" && (
        <ArchivePanel data={data} run={run} close={close} refresh={refresh} />
      )}
      {modal?.kind === "alerts" && (
        <Dialog title="Alertas de sobrecarga" close={close}>
          {alertList.map((a) => (
            <div className="notice" key={a.id}>
              <strong>
                {a.column.name} · {a.count}/{a.limit}
              </strong>
              <p>
                {a.resolvedAt ? "Resuelta" : "Activa"} ·{" "}
                {new Date(a.startedAt).toLocaleString()}
              </p>
            </div>
          ))}
          {!alertList.length && <p>Sin alertas.</p>}
        </Dialog>
      )}
      {["column", "structure", "boardsettings"].includes(modal?.kind) && (
        <Structure
          modal={modal}
          board={board}
          run={run}
          close={close}
          refresh={refresh}
        />
      )}
      {admin && modal?.kind === "detail" && null}
      {admin && board && (
        <button
          className="detail-access"
          onClick={() => {
            const c = board.columns.flatMap((c) => c.cards)[0];
            if (c)
              setModal({
                kind: "detail",
                card: c,
                col: board.columns.find((col) => col.id === c.columnId),
              });
          }}
          hidden
        />
      )}
    </div>
  );
}
function Auth({ run, error, busy, done }) {
  const [username, setName] = useState(""),
    [password, setPassword] = useState("");
  return (
    <div className="authscreen">
      <form
        className="authbox"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () =>
            done(await api("/auth/login", "POST", { username, password })),
          );
        }}
      >
        <h1>Kanvia</h1>
        <p>Ingresa con tu cuenta</p>
        <label>
          Usuario
          <input
            required
            autoComplete="username"
            value={username}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy} className="btn primary">
          Ingresar
        </button>
      </form>
    </div>
  );
}
function Password({ run, error, busy, done }) {
  return (
    <div className="authscreen">
      <form
        className="authbox"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(async () => {
            await api("/auth/password", "POST", Object.fromEntries(f));
            done();
          });
        }}
      >
        <h2>Cambia tu contraseña temporal</h2>
        <label>
          Contraseña actual
          <input
            name="currentPassword"
            type="password"
            required
            autoComplete="current-password"
          />
        </label>
        <label>
          Nueva contraseña
          <input
            name="newPassword"
            type="password"
            required
            minLength={12}
            autoComplete="new-password"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="btn primary">
          Guardar y volver a ingresar
        </button>
      </form>
    </div>
  );
}
function Detail({
  card,
  col,
  board,
  people,
  editable,
  admin,
  run,
  close,
  refresh,
  onEdit,
  onMove,
  relatedBoards,
  goBoard,
}) {
  const [tab, setTab] = useState("history"),
    [note, setNote] = useState(""),
    [column, setColumn] = useState(card.columnId),
    [recommendation, setRecommendation] = useState(null);
  return (
    <Dialog wide title={card.name} close={close}>
      <div className="row tabs">
        <button className="btn" onClick={() => setTab("history")}>
          Historial
        </button>
        <button className="btn" onClick={() => setTab("notes")}>
          Notas
        </button>
        {admin && (
          <button className="btn primary" onClick={() => onEdit()}>
            Editar tarjeta
          </button>
        )}
      </div>
      {tab === "history" ? (
        <Timeline card={card} />
      ) : (
        <div>
          {card.notes.map((n) => (
            <article className="notice" key={n.id}>
              <strong>{n.actor}</strong>
              <small> · {new Date(n.createdAt).toLocaleString()}</small>
              <p className="whitespace-pre-wrap">{n.data.text}</p>
            </article>
          ))}
          {!card.notes.length && <p>Sin notas.</p>}
        </div>
      )}
      {editable && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api("/cards/" + card.id + "/notes", "POST", {
                  text: note,
                });
                setNote("");
                await refresh();
                close();
              });
            }}
          >
            <label>
              Agregar nota
              <textarea
                required
                maxLength={10000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <button className="btn">Guardar nota</button>
          </form>
          <form
            className="row sectiongap"
            onSubmit={(e) => {
              e.preventDefault();
              onMove(card, column);
            }}
          >
            <label>
              Etapa
              <select
                aria-label="Etapa"
                value={column}
                onChange={(e) => setColumn(e.target.value)}
              >
                {board.columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn">Mover tarjeta</button>
          </form>
        </>
      )}
      {!!relatedBoards?.length && (
        <section className="sectiongap">
          <h3>Detalle del proyecto · JIRA {card.jira}</h3>
          {relatedBoards.map((b) => (
            <button className="btn" key={b.id} onClick={() => goBoard(b.id)}>
              {b.name}
            </button>
          ))}
        </section>
      )}
      {admin &&
        card.links.map((a) => (
          <div className="row notice" key={a.id}>
            <span>
              {people.find((p) => p.id === a.personId)?.name || a.personId} ·{" "}
              {a.completedAt ? "Cumplido" : "Pendiente"}
            </span>
            <button
              className="btn"
              onClick={() =>
                run(async () => {
                  await api(
                    "/admin/assignments/" + a.assignmentId + "/complete",
                    "POST",
                    { completed: !a.completedAt },
                  );
                  await refresh();
                  close();
                })
              }
            >
              {a.completedAt ? "Reabrir" : "Confirmar cumplimiento"}
            </button>
          </div>
        ))}
      {admin && !card.links.length && (
        <div className="sectiongap">
          <button
            className="btn primary"
            onClick={() =>
              run(async () =>
                setRecommendation(
                  await api("/cards/" + card.id + "/recommend", "POST", {}),
                ),
              )
            }
          >
            Recomendar responsable
          </button>
          {recommendation && (
            <>
              <p className="notice whitespace-pre-wrap">
                {recommendation.analysis}
              </p>
              {recommendation.candidates.map((p) => (
                <div className="notice" key={p.id}>
                  <strong>{p.name}</strong>
                  <p>
                    {p.reason} · Duración orientativa:{" "}
                    {p.weeks ?? "sin estimar"} semanas.
                  </p>
                  <button className="btn" onClick={() => onEdit(p.id)}>
                    Elegir y revisar asignación
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
function ProjectAnalysis({ board, close }) {
  const [report, setReport] = useState(null),
    [loading, setLoading] = useState(true),
    [failure, setFailure] = useState("");
  useEffect(() => {
    let active = true;
    api("/boards/" + board.id + "/analyze", "POST", {})
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((e) => {
        if (active) setFailure(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [board.id]);
  return (
    <Dialog large title={"Análisis del proyecto · " + board.name} close={close}>
      {loading && (
        <p role="status">Analizando tareas, compromisos e historial…</p>
      )}
      {failure && <p role="alert">{failure}</p>}
      {report && (
        <>
          <div className="project-metrics">
            <div>
              <strong>
                {report.progress == null ? "Sin tareas" : report.progress + "%"}
              </strong>
              <span>Avance confirmado</span>
            </div>
            <div>
              <strong>
                {report.doneCards}/{report.totalCards}
              </strong>
              <span>Tareas terminadas</span>
            </div>
            <div>
              <strong>{report.blockedCards}</strong>
              <span>Bloqueadas</span>
            </div>
            <div>
              <strong>{report.overdueCards}</strong>
              <span>Con compromisos vencidos</span>
            </div>
          </div>
          <p>
            {report.basis}. No se estima avance parcial de una tarea en
            desarrollo.
          </p>
          {!!report.unknownStages && (
            <p role="status">
              Configura el significado de {report.unknownStages} etapas de
              tareas para completar la medición.
            </p>
          )}
          <p className="muted">
            Instantánea: {new Date(report.generatedAt).toLocaleString()}. Las
            notas son evidencia pendiente de validación; el riesgo es una
            estimación y no garantiza cumplimiento.
          </p>
          <h3>{report.aiUsed ? report.pattern : "Métricas del tablero"}</h3>
          <p className="whitespace-pre-wrap analysis-text">{report.analysis}</p>
          <DataTable
            label="Tareas del proyecto"
            rows={report.cards}
            searchText={(c) =>
              [
                c.name,
                c.jira,
                c.column,
                ...c.signals,
                ...c.assignments.map((a) => a.name),
              ].join(" ")
            }
            columns={[
              {
                key: "name",
                title: "Tarea",
                render: (c) => (
                  <>
                    <strong>{c.jira}</strong> {c.name}
                  </>
                ),
              },
              {
                key: "stage",
                title: "Etapa",
                render: (c) => (
                  <>
                    {c.column}
                    <small className="block">{stageLabels[c.stageType]}</small>
                  </>
                ),
              },
              {
                key: "age",
                title: "Días en etapa",
                render: (c) => c.stageDays,
              },
              {
                key: "assignments",
                title: "Responsables y compromisos",
                render: (c) =>
                  c.assignments
                    .map(
                      (a) =>
                        `${a.name}: ${a.dueDate || "Sin fecha"}${a.overdue ? " · Vencido" : ""}`,
                    )
                    .join("; ") || "Sin responsable",
              },
              {
                key: "risk",
                title: "Señales",
                render: (c) =>
                  c.signals.join("; ") || "Sin alertas deterministas",
              },
            ]}
          />
        </>
      )}
    </Dialog>
  );
}
function Directory({ type, data, admin, run, close, refresh, select }) {
  const [tableState, setTableState] = useState({
    query: "",
    page: 0,
    size: 10,
    descending: false,
  });
  const [selected, setSelected] = useState(null),
    [editing, setEditing] = useState(null);
  const items = data[type];
  if (editing)
    return (
      <Dialog
        title={type === "people" ? "Responsable" : "Cliente"}
        close={() => setEditing(null)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(async () => {
              const body = { name: f.get("name"), color: editing.color ?? 0 };
              if (type === "people") {
                body.weeklyHours =
                  f.get("weeklyHours") === ""
                    ? null
                    : Number(f.get("weeklyHours"));
                body.clientIds = f.getAll("clients");
              }
              if (editing.id)
                await api("/admin/" + type + "/" + editing.id, "PUT", body);
              else {
                const created = await api(
                  "/" + type,
                  "POST",
                  type === "people"
                    ? { name: body.name, color: body.color }
                    : body,
                );
                if (type === "people")
                  await api("/admin/people/" + created.id, "PUT", body);
              }
              await refresh();
              setEditing(null);
            });
          }}
        >
          <label>
            Nombre
            <input
              name="name"
              required
              maxLength={90}
              defaultValue={editing.name}
            />
          </label>
          {type === "people" && (
            <>
              <label>
                Capacidad semanal (horas)
                <input
                  name="weeklyHours"
                  type="number"
                  min="0"
                  max="168"
                  step=".01"
                  defaultValue={editing.weeklyHours ?? ""}
                />
              </label>
              <fieldset>
                <legend>Especialización por cliente</legend>
                {data.clients.map((c) => (
                  <label className="checkrow" key={c.id}>
                    <input
                      type="checkbox"
                      name="clients"
                      value={c.id}
                      defaultChecked={editing.specialities?.some(
                        (s) => s.clientId === c.id,
                      )}
                    />
                    {c.name}
                  </label>
                ))}
              </fieldset>
            </>
          )}
          <button className="btn primary">Guardar</button>
        </form>
        {editing.id && type === "people" && (
          <button
            className="btn"
            onClick={() =>
              run(async () => {
                await api(
                  "/admin/structure/people/" + editing.id + "/archive",
                  "POST",
                  { archived: true },
                );
                setEditing(null);
                await refresh();
              })
            }
          >
            Archivar responsable
          </button>
        )}
      </Dialog>
    );
  const related = selected
    ? data.boards.flatMap((b) =>
        b.allCards.filter(
          (c) =>
            !c.archivedAt &&
            (type === "people"
              ? c.links.some((a) => a.id === selected.id)
              : c.clients.includes(selected.id)),
        ),
      )
    : [];
  return (
    <Dialog
      large
      title={type === "people" ? "Responsables" : "Clientes"}
      close={close}
    >
      {admin && (
        <button className="btn primary" onClick={() => setEditing({})}>
          Crear {type === "people" ? "responsable" : "cliente"}
        </button>
      )}
      <DataTable
        label={type === "people" ? "Responsables" : "Clientes"}
        rows={items.filter((item) => !item.archivedAt)}
        value={tableState}
        onChange={setTableState}
        searchText={(item) =>
          [
            item.name,
            ...(item.specialities || []).map(
              (s) => data.clients.find((c) => c.id === s.clientId)?.name || "",
            ),
          ].join(" ")
        }
        columns={[
          {
            key: "name",
            title: "Nombre",
            render: (item) => (
              <button className="table-name" onClick={() => setSelected(item)}>
                {item.name}
              </button>
            ),
          },
          ...(type === "people"
            ? [
                {
                  key: "capacity",
                  title: "Capacidad semanal",
                  render: (item) =>
                    item.weeklyHours == null
                      ? "Sin definir"
                      : hoursText(item.weeklyHours),
                },
                {
                  key: "clients",
                  title: "Especialización",
                  render: (item) =>
                    (item.specialities || [])
                      .map(
                        (s) =>
                          data.clients.find((c) => c.id === s.clientId)?.name,
                      )
                      .filter(Boolean)
                      .join(", ") || "Sin especialización",
                },
              ]
            : []),
          {
            key: "cards",
            title: "Tarjetas activas",
            render: (item) =>
              data.boards.reduce(
                (count, b) =>
                  count +
                  b.allCards.filter(
                    (c) =>
                      !c.archivedAt &&
                      (type === "people"
                        ? c.links.some((a) => a.id === item.id)
                        : c.clients.includes(item.id)),
                  ).length,
                0,
              ),
          },
          {
            key: "actions",
            title: "Acciones",
            render: (item) => (
              <div className="row">
                <button className="btn" onClick={() => setSelected(item)}>
                  Ver tarjetas
                </button>
                {admin && (
                  <button
                    className="btn"
                    aria-label={"Editar " + item.name}
                    onClick={() => setEditing(item)}
                  >
                    Editar
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
      {selected && (
        <section className="sectiongap">
          <h3>Tarjetas de {selected.name}</h3>
          {related.map((c) => (
            <button
              className="notice blockbutton"
              key={c.id}
              onClick={() => select(c)}
            >
              {c.name}
            </button>
          ))}
          {!related.length && <p>Sin tarjetas activas.</p>}
        </section>
      )}
    </Dialog>
  );
}
function Structure({ modal, board, run, close, refresh }) {
  const c = modal.col;
  return (
    <Dialog
      title={
        c
          ? "Configurar columna"
          : modal.kind === "boardsettings"
            ? "Configurar tablero"
            : modal.type === "columns"
              ? "Nueva columna"
              : "Nuevo carril"
      }
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(async () => {
            if (c) {
              await api("/admin/structure/columns/" + c.id, "PATCH", {
                name: f.get("name"),
                stageType: f.get("stageType"),
              });
              await api("/columns/" + c.id + "/wip", "PUT", {
                wipLimit: f.get("limit") === "" ? null : Number(f.get("limit")),
              });
            } else if (modal.kind === "boardsettings")
              await api("/admin/structure/boards/" + board.id, "PATCH", {
                name: f.get("name"),
                type: f.get("boardType"),
                jira: f.get("boardJira"),
              });
            else
              await api(
                "/admin/boards/" + board.id + "/" + modal.type,
                "POST",
                {
                  name: f.get("name"),
                  color: 0,
                  ...(modal.type === "columns"
                    ? { stageType: f.get("stageType") }
                    : {}),
                },
              );
            close();
            await refresh();
          });
        }}
      >
        <label>
          Nombre
          <input
            name="name"
            required
            defaultValue={
              c?.name || (modal.kind === "boardsettings" ? board.name : "")
            }
          />
        </label>
        {modal.kind === "boardsettings" && (
          <BoardFields
            defaultType={board.type || "PRIMARY"}
            defaultJira={board.jira || ""}
          />
        )}
        {(c || modal.type === "columns") && (
          <StageSelect defaultValue={c?.stageType || "OTHER"} />
        )}
        {c && (
          <label>
            Límite WIP
            <input
              name="limit"
              type="number"
              min="1"
              defaultValue={c.wipLimit ?? ""}
              placeholder="Sin límite"
            />
          </label>
        )}
        <button className="btn primary">Guardar</button>
      </form>
      {c && (
        <div className="row sectiongap">
          {[-1, 1].map((step) => (
            <button
              key={step}
              className="btn"
              disabled={
                board.columns.findIndex((x) => x.id === c.id) + step < 0 ||
                board.columns.findIndex((x) => x.id === c.id) + step >=
                  board.columns.length
              }
              onClick={() =>
                run(async () => {
                  const next =
                    board.columns[
                      board.columns.findIndex((x) => x.id === c.id) + step
                    ];
                  await api("/admin/structure/columns/" + c.id, "PATCH", {
                    position: next.position,
                  });
                  await api("/admin/structure/columns/" + next.id, "PATCH", {
                    position: c.position,
                  });
                  await refresh();
                  close();
                })
              }
            >
              {step === -1 ? "Izquierda" : "Derecha"}
            </button>
          ))}
        </div>
      )}
      {c && (
        <button
          className="btn sectiongap"
          onClick={() =>
            run(async () => {
              await api(
                "/admin/structure/columns/" + c.id + "/archive",
                "POST",
                { archived: true },
              );
              close();
              await refresh();
            })
          }
        >
          Archivar columna
        </button>
      )}
      {modal.kind === "boardsettings" && (
        <>
          <button
            className="btn sectiongap"
            onClick={() =>
              run(async () => {
                await api(
                  "/admin/structure/boards/" + board.id + "/archive",
                  "POST",
                  { archived: true },
                );
                close();
                await refresh();
              })
            }
          >
            Archivar tablero
          </button>
          <h3 className="sectiongap">Carriles de prioridad</h3>
          {board.lanes.map((l, i) => (
            <div className="row notice" key={l.id}>
              <span>{l.name}</span>
              <button
                className="btn"
                disabled={!i}
                onClick={() =>
                  run(async () => {
                    const prev = board.lanes[i - 1];
                    await api("/admin/structure/lanes/" + l.id, "PATCH", {
                      position: prev.position,
                    });
                    await api("/admin/structure/lanes/" + prev.id, "PATCH", {
                      position: l.position,
                    });
                    await refresh();
                    close();
                  })
                }
              >
                Subir
              </button>
              <button
                className="btn"
                onClick={() =>
                  run(async () => {
                    await api(
                      "/admin/structure/lanes/" + l.id + "/archive",
                      "POST",
                      { archived: true },
                    );
                    await refresh();
                    close();
                  })
                }
              >
                Archivar
              </button>
            </div>
          ))}
        </>
      )}
    </Dialog>
  );
}
function ArchivePanel({ data, run, close, refresh }) {
  const [destinations, setDestinations] = useState({});
  const [archive, setArchive] = useState(null);
  useEffect(() => {
    api("/admin/archive")
      .then(setArchive)
      .catch((error) =>
        run(async () => {
          throw error;
        }),
      );
  }, []);
  return (
    <Dialog wide title="Archivo" close={close}>
      {archive ? (
        ["cards", "boards", "columns", "lanes", "people"].map((type) => (
          <section key={type}>
            <h3>
              {
                {
                  cards: "Tarjetas",
                  boards: "Tableros",
                  columns: "Columnas",
                  lanes: "Carriles",
                  people: "Responsables",
                }[type]
              }
            </h3>
            {archive[type].map((x) => (
              <div className="row notice" key={x.id}>
                <span>{x.name}</span>
                {type === "cards" && (
                  <>
                    <select
                      aria-label={"Etapa para " + x.name}
                      value={destinations[x.id]?.columnId || x.columnId}
                      onChange={(e) =>
                        setDestinations({
                          ...destinations,
                          [x.id]: {
                            ...destinations[x.id],
                            columnId: e.target.value,
                          },
                        })
                      }
                    >
                      {data.boards
                        .find((b) => b.id === x.boardId)
                        ?.columns.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                    <select
                      aria-label={"Carril para " + x.name}
                      value={destinations[x.id]?.laneId || x.laneId}
                      onChange={(e) =>
                        setDestinations({
                          ...destinations,
                          [x.id]: {
                            ...destinations[x.id],
                            laneId: e.target.value,
                          },
                        })
                      }
                    >
                      {data.boards
                        .find((b) => b.id === x.boardId)
                        ?.lanes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </>
                )}
                <button
                  className="btn"
                  onClick={() =>
                    run(async () => {
                      if (type === "cards")
                        await api("/cards/" + x.id + "/archive", "POST", {
                          version: x.version,
                          archived: false,
                          ...destinations[x.id],
                        });
                      else
                        await api(
                          "/admin/structure/" + type + "/" + x.id + "/archive",
                          "POST",
                          { archived: false },
                        );
                      setArchive(await api("/admin/archive"));
                      await refresh();
                    })
                  }
                >
                  Restaurar
                </button>
              </div>
            ))}
          </section>
        ))
      ) : (
        <p>Cargando…</p>
      )}
    </Dialog>
  );
}
function Administration({ run, close, refresh, data }) {
  const [section, setSection] = useState("accounts");
  const [users, setUsers] = useState([]),
    [token, setToken] = useState(""),
    [available, setAvailable] = useState(false),
    [budget, setBudget] = useState(null),
    [preview, setPreview] = useState(null),
    [message, setMessage] = useState("");
  useEffect(() => {
    Promise.all([api("/admin/users"), api("/admin/import"), api("/admin/ai")])
      .then(([u, i, a]) => {
        setUsers(u);
        setAvailable(i.available);
        setBudget(a);
      })
      .catch((error) => setMessage(error.message));
  }, []);
  return (
    <Dialog large title="Administración" close={close}>
      <nav className="settings-tabs" aria-label="Operaciones de administración">
        {[
          ["accounts", "Cuentas"],
          ["automation", "Automatización"],
          ["import", "Importación"],
          ["ai", "Asistencia IA"],
        ].map(([id, title]) => (
          <button
            type="button"
            key={id}
            className={"btn " + (section === id ? "primary" : "")}
            aria-pressed={section === id}
            onClick={() => {
              setSection(id);
              setMessage("");
            }}
          >
            {title}
          </button>
        ))}
      </nav>
      <section className="settings-section" hidden={section !== "accounts"}>
        <h3>Cuentas</h3>
        <DataTable
          label="Cuentas"
          rows={users}
          searchText={(u) => [u.name, u.username, u.role].join(" ")}
          columns={[
            { key: "name", title: "Nombre", render: (u) => u.name },
            { key: "username", title: "Usuario", render: (u) => u.username },
            {
              key: "role",
              title: "Rol",
              render: (u) =>
                u.id === "initial-admin" || u.id === "initial-service" ? (
                  u.role
                ) : (
                  <select
                    aria-label={"Rol de " + u.name}
                    value={u.role}
                    onChange={(e) => {
                      const role = e.target.value;
                      run(async () => {
                        await api("/admin/users/" + u.id, "PATCH", { role });
                        setUsers(await api("/admin/users"));
                      });
                    }}
                  >
                    <option value="DOCUMENTATION">Documentación</option>
                    <option value="ADMIN">Administrador</option>
                  </select>
                ),
            },
            {
              key: "status",
              title: "Estado",
              render: (u) => (u.active ? "Activa" : "Inactiva"),
            },
            {
              key: "actions",
              title: "Acciones",
              render: (u) =>
                u.id !== "initial-admin" && u.id !== "initial-service" ? (
                  <button
                    className="btn"
                    onClick={() =>
                      run(async () => {
                        await api("/admin/users/" + u.id, "PATCH", {
                          active: !u.active,
                        });
                        setUsers(await api("/admin/users"));
                      })
                    }
                  >
                    {u.active ? "Desactivar" : "Activar"}
                  </button>
                ) : null,
            },
          ]}
        />
        <form
          className="adminform"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const form = e.currentTarget;
            run(async () => {
              await api("/admin/users", "POST", {
                username: f.get("username"),
                name: f.get("name"),
                password: f.get("password"),
                role: f.get("role"),
                personId: f.get("personId") || null,
              });
              setUsers(await api("/admin/users"));
              form.reset();
            });
          }}
        >
          <label>
            Nombre
            <input name="name" required />
          </label>
          <label>
            Usuario
            <input name="username" required pattern="[a-z0-9._-]{3,80}" />
          </label>
          <label>
            Contraseña temporal
            <input
              name="password"
              type="password"
              minLength="12"
              required
              autoComplete="new-password"
            />
          </label>
          <label>
            Rol
            <select name="role">
              <option value="DOCUMENTATION">Documentación</option>
              <option value="ADMIN">Administrador</option>
            </select>
          </label>
          <label>
            Responsable vinculado
            <select name="personId">
              <option value="">Sin vincular</option>
              {data.people
                .filter((p) => !p.archivedAt)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          <button className="btn primary">Crear cuenta</button>
        </form>
      </section>
      <section className="settings-section" hidden={section !== "automation"}>
        <h3>Token de Automatización</h3>
        <div className="row">
          <button
            className="btn"
            onClick={() =>
              run(async () =>
                setToken((await api("/admin/service-token", "POST", {})).token),
              )
            }
          >
            Emitir o reemplazar token
          </button>
          <button
            className="btn"
            onClick={() =>
              run(async () => {
                await api("/admin/service-token", "DELETE");
                setToken("");
                setMessage("Token revocado");
              })
            }
          >
            Revocar
          </button>
        </div>
        {token && (
          <label>
            Guarda este secreto ahora
            <input readOnly value={token} onFocus={(e) => e.target.select()} />
          </label>
        )}
      </section>
      <section className="settings-section" hidden={section !== "import"}>
        <h3>Importación inicial</h3>
        <p>
          {available
            ? "Selecciona una copia JSON. Se importará después de revisar los totales."
            : "La instalación ya contiene datos. Importación deshabilitada."}
        </p>
        {available && (
          <>
            <input
              aria-label="Copia JSON"
              type="file"
              accept=".json"
              onChange={async (e) => {
                const f = e.target.files[0];
                if (!f) return;
                try {
                  const json = JSON.parse(await f.text());
                  setPreview(json);
                } catch {
                  setMessage("Archivo no válido");
                }
              }}
            />
            {preview && (
              <div className="notice">
                <p>
                  {preview.boards?.length || 0} tableros ·{" "}
                  {preview.people?.length || 0} responsables ·{" "}
                  {preview.clients?.length || 0} clientes
                </p>
                <button
                  className="btn primary"
                  onClick={() =>
                    run(async () => {
                      const result = await api(
                        "/admin/import",
                        "POST",
                        preview,
                      );
                      setAvailable(false);
                      setMessage(
                        "Importación completada: " + result.cards + " tarjetas",
                      );
                      await refresh();
                    })
                  }
                >
                  Confirmar importación
                </button>
              </div>
            )}
          </>
        )}
      </section>
      <section className="settings-section" hidden={section !== "ai"}>
        <h3>Asistencia agéntica</h3>
        {budget && (
          <form
            className="adminform"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              run(async () => {
                const result = await api("/admin/ai", "PUT", {
                  enabled: f.get("enabled") === "on",
                  provider: f.get("provider"),
                  model: f.get("model"),
                  remainingCalls: Number(f.get("calls")),
                  maxOutputTokens: Number(f.get("tokens")),
                });
                setBudget(result);
                setMessage("Configuración guardada");
              });
            }}
          >
            <label className="checkrow">
              <input
                name="enabled"
                type="checkbox"
                defaultChecked={budget.enabled}
              />
              Habilitar con cuota gratuita o créditos verificados
            </label>
            <label>
              Proveedor
              <select name="provider" defaultValue={budget.provider}>
                <option value="openai">OpenAI</option>
                <option value="google">Gemini</option>
              </select>
            </label>
            <label>
              Modelo
              <input name="model" required defaultValue={budget.model} />
            </label>
            <label>
              Llamadas autorizadas
              <input
                name="calls"
                type="number"
                min="0"
                max="1000"
                required
                defaultValue={budget.remainingCalls}
              />
            </label>
            <label>
              Máximo de tokens de respuesta
              <input
                name="tokens"
                type="number"
                min="64"
                max="2000"
                defaultValue={budget.maxOutputTokens}
              />
            </label>
            <p>
              Verifica créditos y límites del proveedor antes de habilitar. Las
              claves se configuran en el servidor.
            </p>
            <button className="btn primary">Guardar configuración</button>
          </form>
        )}
      </section>
      {message && <p role="status">{message}</p>}
    </Dialog>
  );
}
createRoot(document.getElementById("root")).render(<App />);
