import React from "react";
export const stageLabels = {
  OTHER: "Sin clasificar",
  BACKLOG: "Por iniciar",
  IN_PROGRESS: "En desarrollo",
  BLOCKED: "Bloqueado",
  DONE: "Terminado",
};
export function StageSelect({
  name = "stageType",
  value,
  defaultValue,
  onChange,
  label = "Significado de la etapa",
}) {
  return (
    <label>
      {label}
      <select
        aria-label={label}
        name={name}
        value={value}
        defaultValue={defaultValue}
        onChange={onChange}
      >
        {Object.entries(stageLabels).map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
export function BoardFields({
  type,
  defaultType,
  jira,
  defaultJira,
  onType,
  onJira,
}) {
  return (
    <div className="board-fields">
      <label>
        Tipo de tablero
        <select
          aria-label="Tipo de tablero"
          name="boardType"
          value={type}
          defaultValue={defaultType}
          onChange={onType}
        >
          <option value="PRIMARY">Principal · seguimiento del equipo</option>
          <option value="SECONDARY">Secundario · tareas de un proyecto</option>
        </select>
      </label>
      <label>
        JIRA del tablero
        <input
          name="boardJira"
          maxLength={80}
          value={jira}
          defaultValue={defaultJira}
          onChange={onJira}
          placeholder="Ej. PROY-123"
        />
      </label>
      <p className="muted">
        Usa el mismo código JIRA de la tarjeta general para relacionarla con
        este tablero.
      </p>
    </div>
  );
}
