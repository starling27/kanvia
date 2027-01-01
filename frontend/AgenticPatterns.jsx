import React, { useEffect, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Dialog } from "../app";
import { DataTable } from "./DataTable";
import { stageLabels } from "./BoardFields";

// Primero responden las reglas; el modelo solo se llama cuando se pide la explicación.
function useCase(api, path) {
  const [result, setResult] = useState(null),
    [loading, setLoading] = useState(false),
    [failure, setFailure] = useState("");
  async function execute(body = { explain: false }) {
    setLoading(true);
    setFailure("");
    try {
      setResult(await api(path, "POST", body));
    } catch (error) {
      setFailure(error.message);
    } finally {
      setLoading(false);
    }
  }
  return { result, loading, failure, execute };
}

function Status({ loading, failure }) {
  return (
    <>
      {loading && <p role="status">Calculando…</p>}
      {failure && <p role="alert">{failure}</p>}
    </>
  );
}

// El texto del modelo puede arrastrar lo que otros escribieron en las notas: se dibuja el
// Markdown sin HTML, sin imágenes y sin enlaces que se puedan abrir.
const answerParts = {
  a: ({ children }) => <>{children}</>,
  img: () => null,
  table: ({ node, ...props }) => (
    <div className="answer-table">
      <table {...props} />
    </div>
  ),
};

function Answer({ text, className = "" }) {
  return (
    <div className={"answer " + className}>
      <Markdown remarkPlugins={[remarkGfm]} components={answerParts}>
        {text}
      </Markdown>
    </div>
  );
}

function Explanation({ result, loading, execute }) {
  return (
    <div className="sectiongap">
      {result.aiNote && <p role="status">{result.aiNote}</p>}
      {result.explanation && (
        <>
          <h3>Explicación de la IA</h3>
          <Answer className="analysis-text" text={result.explanation} />
        </>
      )}
      <button
        className="btn"
        disabled={loading}
        onClick={() => execute({ explain: true })}
      >
        Explicar con IA
      </button>
    </div>
  );
}

// La traza es el patrón a la vista: qué pidió el modelo y qué le respondió el código.
function Trace({ steps }) {
  if (!steps?.length) return null;
  const tokens = steps.reduce((n, s) => n + (s.tokens || 0), 0);
  return (
    <details className="sectiongap">
      <summary>
        Ver cómo lo hizo: {steps.length} {steps.length === 1 ? "paso" : "pasos"}
        , {tokens} tokens
      </summary>
      <ol>
        {steps.map((s) => (
          <li key={s.step} className="notice">
            <strong>Paso {s.step}</strong>{" "}
            <small className="muted">
              {s.tokens ?? "?"} tokens · {(s.ms / 1000).toFixed(1)} s
            </small>
            {(s.tools || []).map((t, i) => (
              <div key={i} className="trace-call">
                <p>
                  Pide <strong>{t.name}</strong>
                </p>
                <code>{t.input}</code>
                <p>Observa</p>
                <code>{t.output}</code>
              </div>
            ))}
            {s.text && <Answer text={s.text} />}
          </li>
        ))}
      </ol>
    </details>
  );
}

const people = (card) =>
  card.assignees
    .map(
      (a) =>
        a.name +
        (a.dueDate
          ? (a.overdue ? ", venció el " : ", vence el ") + a.dueDate
          : ""),
    )
    .join("; ") || "Sin responsable";

// Pocas tarjetas y ya elegidas por el agente: una lista basta, sin buscador ni páginas.
function CardList({ label, cards }) {
  return (
    <section>
      <h3 id="agent-cards">{label}</h3>
      <ul className="card-list" aria-labelledby="agent-cards">
        {cards.map((c) => (
          <li key={c.id}>
            <CardLine card={c} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function CardLine({ card: c }) {
  return (
    <>
      <p>
        <strong>{c.name}</strong> <span className="card-ref">{c.ref}</span>
      </p>
      <p className="muted">
        {[c.jira, c.board, c.column, people(c)].filter(Boolean).join(" · ")}
      </p>
    </>
  );
}

// El recorrido: de la tarjeta detenida a la causa, con la frase que llevó a la siguiente.
function Trail({ diagnosis: d, path }) {
  const cause = d.causa.ref;
  const steps = [
    ...path.filter((c) => c.ref !== cause),
    ...path.filter((c) => c.ref === cause),
  ];
  return (
    <section>
      <h3 id="agent-trail">Cómo se llega a la causa</h3>
      <ol className="trail" aria-labelledby="agent-trail">
        {steps.map((c) => (
          <li key={c.id} className={c.ref === cause ? "cause" : ""}>
            <CardLine card={c} />
            {d.evidencias
              .filter((e) => e.ref.trim().toUpperCase() === c.ref)
              .map((e, i) => (
                <blockquote key={i}>“{e.cita}”</blockquote>
              ))}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function QuestionPanel({ api }) {
  const { result, loading, failure, execute } = useCase(api, "/agentic/ask");
  return (
    <>
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          execute({
            question: new FormData(e.currentTarget).get("question"),
          });
        }}
      >
        <label>
          Pregunta
          <input
            name="question"
            required
            minLength="3"
            maxLength="500"
            placeholder="¿Qué tarjetas hay en una columna y quién las tiene?"
          />
        </label>
        <button className="btn primary" disabled={loading}>
          Preguntar
        </button>
      </form>
      <Status loading={loading} failure={failure} />
      {result && !loading && (
        <div className="agent-result">
          {result.aiNote && <p role="status">{result.aiNote}</p>}
          {result.explanation && (
            <Answer className="notice" text={result.explanation} />
          )}
          {!!result.evidence.length && (
            <CardList label="Tarjetas consultadas" cards={result.evidence} />
          )}
          <Trace steps={result.trace} />
        </div>
      )}
    </>
  );
}

export function DiagnosisPanel({ api, card }) {
  const { result, loading, failure, execute } = useCase(
    api,
    "/cards/" + card.id + "/diagnose",
  );
  const d = result?.diagnosis;
  return (
    <div className="sectiongap">
      <button
        className="btn primary"
        disabled={loading}
        onClick={() => execute({})}
      >
        Investigar causa
      </button>
      <Status loading={loading} failure={failure} />
      {result && !loading && (
        <div className="agent-result">
          {result.aiNote && <p role="status">{result.aiNote}</p>}
          {d && (
            <>
              <section className="cause-summary">
                <p className="muted">Causa raíz</p>
                <h3>{d.causa.name}</h3>
                <p>{d.hechos.join(" ")}</p>
                <p>
                  <strong>Qué hacer primero:</strong> {d.accion}
                </p>
              </section>
              <Trail diagnosis={d} path={result.path} />
              <section>
                <h3>Explicación del agente</h3>
                <Answer text={d.explicacion} />
              </section>
            </>
          )}
          {!d && !!result.path.length && (
            <CardList label="Tarjetas leídas" cards={result.path} />
          )}
          <Trace steps={result.trace} />
        </div>
      )}
    </div>
  );
}

// Un candidato por fila: quién, cuánto quedaría ocupado y qué hacer. Los datos ya vienen ordenados.
function Candidate({ person: p, position, hours, onChoose }) {
  const total = Math.round((p.assignedHours + hours) * 100) / 100;
  const load = p.weeklyHours ? (total / p.weeklyHours) * 100 : null;
  return (
    <li
      className={"candidate" + (position === 1 && load != null ? " first" : "")}
    >
      <div className="candidate-who">
        <strong>{p.name}</strong>
        {position === 1 && load != null && (
          <span className="candidate-badge">Primera opción</span>
        )}
        {p.clientMatches > 0 && (
          <small>
            {p.clientMatches === 1
              ? "Conoce a 1 cliente de la tarjeta"
              : `Conoce a ${p.clientMatches} clientes de la tarjeta`}
          </small>
        )}
        {p.missingEstimates > 0 && (
          <small>
            {p.missingEstimates === 1
              ? "Tiene 1 tarea sin estimar"
              : `Tiene ${p.missingEstimates} tareas sin estimar`}
          </small>
        )}
      </div>
      {load == null ? (
        <p className="candidate-load">Falta definir la capacidad semanal.</p>
      ) : (
        <div className="candidate-load">
          <p>
            <strong>{total} h</strong> de {p.weeklyHours} h semanales
          </p>
          <div className="load-bar" aria-hidden="true">
            <span
              className={load > 100 ? "over" : ""}
              style={{ width: Math.min(load, 100) + "%" }}
            />
          </div>
          {load > 100 && <small>Necesita {p.weeks} semanas</small>}
        </div>
      )}
      <button
        className="btn"
        aria-label={"Elegir y revisar asignación de " + p.name}
        onClick={() => onChoose(p.id)}
      >
        Elegir
      </button>
    </li>
  );
}

export function RecommendationPanel({ api, card, onChoose }) {
  const { result, loading, failure, execute } = useCase(
    api,
    "/cards/" + card.id + "/recommend",
  );
  const ranked = result?.candidates.some((p) => p.weeklyHours);
  return (
    <div className="sectiongap">
      <button
        className="btn primary"
        disabled={loading}
        onClick={() => execute()}
      >
        Recomendar responsable
      </button>
      <Status loading={loading} failure={failure} />
      {result && (
        <div className="agent-result">
          <p className="muted">
            {ranked
              ? "Horas pendientes de cada persona si recibe esta tarjeta. Elegir abre la asignación para que la confirmes."
              : result.analysis}
          </p>
          <ol className="candidates">
            {result.candidates.map((p, i) => (
              <Candidate
                key={p.id}
                person={p}
                position={i + 1}
                hours={Number(card.totalHours) || 0}
                onChoose={onChoose}
              />
            ))}
          </ol>
          <Explanation result={result} loading={loading} execute={execute} />
        </div>
      )}
    </div>
  );
}

export function ProjectRiskPanel({ api, board }) {
  const { result, loading, failure, execute } = useCase(
    api,
    "/boards/" + board.id + "/analyze",
  );
  useEffect(() => {
    execute();
  }, [board.id]);
  return (
    <>
      <Status loading={loading} failure={failure} />
      {result && (
        <>
          <div className="project-metrics">
            <div>
              <strong>
                {result.progress == null ? "Sin tareas" : result.progress + "%"}
              </strong>
              <span>Avance confirmado</span>
            </div>
            <div>
              <strong>
                {result.doneCards}/{result.totalCards}
              </strong>
              <span>Tareas terminadas</span>
            </div>
            <div>
              <strong>{result.blockedCards}</strong>
              <span>Bloqueadas</span>
            </div>
            <div>
              <strong>{result.overdueCards}</strong>
              <span>Con compromisos vencidos</span>
            </div>
          </div>
          <p>
            {result.basis}. No se estima avance parcial de una tarea en
            desarrollo.
          </p>
          <p className="muted">
            Instantánea: {new Date(result.generatedAt).toLocaleString()}. El
            riesgo se calcula con reglas y no garantiza cumplimiento.
          </p>
          <h3>Riesgo {result.risk.level}</h3>
          <p>{result.analysis}</p>
          <ul className="findings">
            {result.risk.findings.map((f) => (
              <li key={f.cardId + f.evidence}>
                <strong>{f.name}</strong>
                <p>{f.evidence}</p>
                <p className="muted">{f.action}</p>
              </li>
            ))}
          </ul>
          {!!result.totalCards && (
            <Explanation result={result} loading={loading} execute={execute} />
          )}
          <DataTable
            label="Tareas del proyecto"
            rows={result.cards}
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
                        `${a.name}${a.kind === "VIRTUAL" ? " (Virtual · externo)" : ""}: ${a.dueDate || "Sin fecha"}${a.overdue ? " · Vencido" : ""}`,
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
    </>
  );
}

const cases = [
  {
    id: "ask",
    title: "Pregúntale al tablero",
    rules:
      "Patrón: uso de herramientas. El modelo entiende la pregunta y elige los filtros; el código consulta, cuenta y suma.",
    model:
      "Solo consulta. Si el modelo responde sin consultar o cita una tarjeta que no vio, su respuesta no se muestra.",
  },
  {
    id: "stalled",
    title: "Tarjeta detenida",
    rules:
      "Patrón: ReAct. El agente lee las notas, sigue la pista de una tarjeta a otra y busca la causa raíz.",
    model:
      "Solo consulta. El código valida que las tarjetas se hayan leído y que cada cita exista en sus notas.",
  },
  {
    id: "assignee",
    title: "Asignación de responsable",
    rules:
      "Las reglas ordenan por capacidad definida, afinidad con clientes, semanas proyectadas y tareas sin estimar. Lo terminado no cuenta como carga.",
    model: "La IA, a pedido, redacta la comparación sin cambiar el orden.",
  },
  {
    id: "risk",
    title: "Riesgo del proyecto",
    rules:
      "Las reglas calculan avance, vencimientos, bloqueos y nivel de riesgo en tableros secundarios.",
    model:
      "La IA, a pedido, interpreta notas y justificaciones; el código verifica su informe.",
  },
];

export function AgenticPatterns({ api, boards, close, onChoose }) {
  const [active, setActive] = useState("ask"),
    [stalledId, setStalledId] = useState(""),
    [cardId, setCardId] = useState(""),
    [boardId, setBoardId] = useState("");
  const unassigned = boards.flatMap((board) =>
    board.allCards
      .filter((c) => !c.archivedAt && !c.links.length && c.totalHours)
      .map((card) => ({ board, card })),
  );
  // Primero las bloqueadas: son las que más sentido tiene investigar.
  const stage = (board, card) =>
    board.columns.find((c) => c.id === card.columnId)?.stageType;
  const open = boards
    .flatMap((board) =>
      board.allCards
        .filter((c) => !c.archivedAt && stage(board, c) !== "DONE")
        .map((card) => ({ board, card })),
    )
    .sort(
      (a, b) =>
        (stage(b.board, b.card) === "BLOCKED") -
        (stage(a.board, a.card) === "BLOCKED"),
    );
  const secondary = boards.filter((b) => b.type === "SECONDARY");
  const chosen = unassigned.find((x) => x.card.id === cardId);
  const project = secondary.find((b) => b.id === boardId);
  const current = cases.find((c) => c.id === active);
  return (
    <Dialog large title="Patrones agénticos" close={close}>
      <nav className="settings-tabs" aria-label="Casos de uso">
        {cases.map((c) => (
          <button
            key={c.id}
            className={"btn " + (active === c.id ? "primary" : "")}
            aria-pressed={active === c.id}
            onClick={() => setActive(c.id)}
          >
            {c.title}
          </button>
        ))}
      </nav>
      <p>{current.rules}</p>
      <p className="muted">{current.model}</p>
      {/* Los cuatro casos siguen montados: cambiar de pestaña no borra resultados ni
          interrumpe una consulta en curso. El estado se pierde al cerrar el modal. */}
      <div hidden={active !== "ask"}>
        <QuestionPanel api={api} />
      </div>
      <div hidden={active !== "stalled"}>
        <label>
          Tarjeta por investigar
          <select
            value={stalledId}
            onChange={(e) => setStalledId(e.target.value)}
          >
            <option value="">Seleccionar tarjeta</option>
            {open.map(({ board, card }) => (
              <option key={card.id} value={card.id}>
                {stage(board, card) === "BLOCKED" ? "Bloqueada · " : ""}
                {board.name} · {card.name}
              </option>
            ))}
          </select>
        </label>
        {stalledId && (
          <DiagnosisPanel key={stalledId} api={api} card={{ id: stalledId }} />
        )}
      </div>
      <div hidden={active !== "assignee"}>
        <label>
          Tarjeta sin responsable y con horas
          <select value={cardId} onChange={(e) => setCardId(e.target.value)}>
            <option value="">Seleccionar tarjeta</option>
            {unassigned.map(({ board, card }) => (
              <option key={card.id} value={card.id}>
                {board.name} · {card.name}
              </option>
            ))}
          </select>
        </label>
        {chosen && (
          <RecommendationPanel
            key={chosen.card.id}
            api={api}
            card={chosen.card}
            onChoose={(personId) =>
              onChoose(chosen.board, chosen.card, personId)
            }
          />
        )}
      </div>
      <div hidden={active !== "risk"}>
        <label>
          Tablero secundario
          <select value={boardId} onChange={(e) => setBoardId(e.target.value)}>
            <option value="">Seleccionar tablero</option>
            {secondary.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        {project && (
          <ProjectRiskPanel key={project.id} api={api} board={project} />
        )}
      </div>
    </Dialog>
  );
}
