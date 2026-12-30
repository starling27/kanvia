import React, { useEffect, useState } from "react";
import { Dialog } from "../app";
import { DataTable } from "./DataTable";
import { stageLabels } from "./BoardFields";

// Primero responden las reglas; el modelo solo se llama cuando se pide la explicación.
function useCase(api, path) {
  const [result, setResult] = useState(null),
    [loading, setLoading] = useState(false),
    [failure, setFailure] = useState("");
  async function execute(explain = false) {
    setLoading(true);
    setFailure("");
    try {
      setResult(await api(path, "POST", { explain }));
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

function Explanation({ result, loading, execute }) {
  return (
    <div className="sectiongap">
      {result.aiNote && <p role="status">{result.aiNote}</p>}
      {result.explanation && (
        <>
          <h3>Explicación de la IA</h3>
          <p className="whitespace-pre-wrap analysis-text">
            {result.explanation}
          </p>
        </>
      )}
      <button className="btn" disabled={loading} onClick={() => execute(true)}>
        Explicar con IA
      </button>
    </div>
  );
}

export function RecommendationPanel({ api, card, onChoose }) {
  const { result, loading, failure, execute } = useCase(
    api,
    "/cards/" + card.id + "/recommend",
  );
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
        <>
          <p className="notice">{result.analysis}</p>
          {result.candidates.map((p) => (
            <div className="notice" key={p.id}>
              <strong>{p.name}</strong>
              <p>
                {p.reason} Semanas proyectadas: {p.weeks ?? "sin estimar"}.
              </p>
              <button className="btn" onClick={() => onChoose(p.id)}>
                Elegir y revisar asignación
              </button>
            </div>
          ))}
          <Explanation result={result} loading={loading} execute={execute} />
        </>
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
          {result.risk.findings.map((f) => (
            <div className="notice" key={f.cardId + f.evidence}>
              <strong>{f.name}</strong>
              <p>
                {f.evidence} {f.action}
              </p>
            </div>
          ))}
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
    </>
  );
}

const cases = [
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
  const [active, setActive] = useState("assignee"),
    [cardId, setCardId] = useState(""),
    [boardId, setBoardId] = useState("");
  const unassigned = boards.flatMap((board) =>
    board.allCards
      .filter((c) => !c.archivedAt && !c.links.length && c.totalHours)
      .map((card) => ({ board, card })),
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
      {active === "assignee" ? (
        <>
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
        </>
      ) : (
        <>
          <label>
            Tablero secundario
            <select
              value={boardId}
              onChange={(e) => setBoardId(e.target.value)}
            >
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
        </>
      )}
    </Dialog>
  );
}
