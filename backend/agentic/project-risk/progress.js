const DAY = 86400000;
function projectProgress(board, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const cards = board.cards.filter((c) => !c.archivedAt);
  const columns = new Map(board.columns.map((c) => [c.id, c]));
  const rows = cards.map((c) => {
    const column = columns.get(c.columnId);
    const events = [...c.events].sort(
      (a, b) => a.createdAt - b.createdAt || a.sequence - b.sequence,
    );
    let enteredAt = c.createdAt;
    let previousColumn;
    const visits = [];
    for (const e of events)
      if (e.data.column) {
        if (e.data.column.id !== previousColumn) {
          if (visits.length) visits.at(-1).until = e.createdAt;
          enteredAt = e.createdAt;
          visits.push({
            columnId: e.data.column.id,
            column: e.data.column.name,
            stageType: columns.get(e.data.column.id)?.stageType || "OTHER",
            since: e.createdAt,
            until: now,
          });
        }
        previousColumn = e.data.column.id;
      }
    const assignments = c.assignments.map((a) => ({
      personId: a.personId,
      name: a.person.name,
      kind: a.person.kind || "REAL",
      hours: a.hours == null ? null : Number(a.hours),
      dueDate: a.dueDate?.toISOString().slice(0, 10) || null,
      completed: !!a.completedAt,
      overdue:
        column?.stageType !== "DONE" &&
        !a.completedAt &&
        !!a.dueDate &&
        a.dueDate.toISOString().slice(0, 10) < today,
    }));
    const commitments = events
      .filter((e) => e.data.people)
      .flatMap((e) =>
        e.data.people.map((p) => ({
          at: e.createdAt,
          personId: p.id,
          kind: p.kind || "REAL",
          date: p.date || null,
          columnId: e.data.column.id,
        })),
      );
    return {
      id: c.id,
      name: c.name,
      jira: c.jira,
      description: c.description,
      version: c.version,
      column: column?.name || "Etapa retirada",
      stageType: column?.stageType || "OTHER",
      hours: c.totalHours == null ? null : Number(c.totalHours),
      ageDays: Math.max(0, Math.floor((now - c.createdAt) / DAY)),
      stageDays: Math.max(0, Math.floor((now - enteredAt) / DAY)),
      executionDays:
        Math.round(
          (visits
            .filter((v) => v.stageType === "IN_PROGRESS")
            .reduce((sum, v) => sum + Math.max(0, v.until - v.since), 0) /
            DAY) *
            100,
        ) / 100,
      historyPartial:
        !events.some((e) => e.type === "CREATED") ||
        events.some((e) => e.data.partial),
      assignments,
      commitments,
      visits,
      notes: events
        .filter((e) => e.type === "NOTE")
        .map((e) => ({
          at: e.createdAt,
          text: e.data.text,
          actorId: e.actorId,
        })),
      signals: [
        ...(column?.stageType === "BLOCKED" ? ["Bloqueada"] : []),
        ...(assignments.some((a) => a.overdue && a.kind !== "VIRTUAL")
          ? ["Compromiso vencido sin cumplimiento confirmado"]
          : []),
        ...(assignments.some((a) => a.overdue && a.kind === "VIRTUAL")
          ? ["Compromiso de equipo externo vencido"]
          : []),
        ...(column?.stageType !== "DONE" &&
        assignments.some(
          (a) => a.kind === "VIRTUAL" && !a.dueDate && !a.completed,
        )
          ? ["Compromiso de equipo externo pendiente de definir"]
          : []),
        ...(column?.stageType === "IN_PROGRESS" && !assignments.length
          ? ["En desarrollo sin responsable"]
          : []),
        ...(column?.stageType === "IN_PROGRESS" &&
        assignments.some((a) => !a.dueDate)
          ? ["Compromiso de etapa pendiente"]
          : []),
        ...(!column || column.stageType === "OTHER"
          ? ["Significado de la etapa pendiente de configurar"]
          : []),
      ],
    };
  });
  const done = rows.filter((c) => c.stageType === "DONE");
  const estimated = rows.filter((c) => c.hours > 0);
  const totalHours = estimated.reduce((sum, c) => sum + c.hours, 0);
  const doneHours = done.reduce((sum, c) => sum + (c.hours || 0), 0);
  const completeEstimates = rows.length > 0 && estimated.length === rows.length;
  return {
    generatedAt: now.toISOString(),
    board: {
      id: board.id,
      name: board.name,
      jira: board.jira,
      type: board.type,
    },
    totalCards: rows.length,
    doneCards: done.length,
    totalHours,
    doneHours,
    progress: rows.length
      ? Math.round(
          10000 *
            (completeEstimates
              ? doneHours / totalHours
              : done.length / rows.length),
        ) / 100
      : null,
    basis: completeEstimates
      ? "Horas de tareas terminadas / horas totales"
      : "Tareas terminadas / tareas activas; faltan estimaciones en horas",
    estimatedCards: estimated.length,
    unknownStages: rows.filter((c) => c.stageType === "OTHER").length,
    blockedCards: rows.filter((c) => c.stageType === "BLOCKED").length,
    overdueCards: rows.filter((c) => c.assignments.some((a) => a.overdue))
      .length,
    cards: rows,
  };
}
module.exports = { projectProgress };
