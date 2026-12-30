import React, { useState } from "react";

export function DataTable({ label, rows, columns, searchText, value, onChange }) {
  const [local, setLocal] = useState({ query: "", page: 0, size: 10, descending: false });
  const state = value || local;
  const setState = onChange || setLocal;
  const update = patch => setState({ ...state, ...patch });
  const normalize = text => String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
  const query = normalize(state.query.trim());
  const matching = rows.filter(row => normalize(searchText(row)).includes(query))
    .sort((a, b) => (state.descending ? -1 : 1) * a.name.localeCompare(b.name, "es"));
  const pages = Math.max(1, Math.ceil(matching.length / state.size));
  const page = Math.min(state.page, pages - 1);
  const start = page * state.size;
  return <div className="data-table">
    <div className="row table-controls">
      <label>Buscar {label.toLocaleLowerCase("es")}
        <input type="search" value={state.query} onChange={event => update({ query: event.target.value, page: 0 })} placeholder="Buscar por nombre…" />
      </label>
      <label>Filas por página
        <select aria-label="Filas por página" value={state.size} onChange={event => update({ size: Number(event.target.value), page: 0 })}>
          {[10, 25, 50].map(size => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
      <button className="btn" type="button" onClick={() => update({ descending: !state.descending, page: 0 })}>
        {state.descending ? "Nombre Z–A" : "Nombre A–Z"}
      </button>
    </div>
    <div className="data-table-scroll">
      <table aria-label={label}>
        <thead><tr>{columns.map(column => <th key={column.key} scope="col">{column.title}</th>)}</tr></thead>
        <tbody>{matching.slice(start, start + state.size).map(row =>
          <tr key={row.id}>{columns.map(column => <td key={column.key}>{column.render(row)}</td>)}</tr>
        )}</tbody>
      </table>
      {!matching.length && <p className="table-empty" role="status">No se encontraron resultados.</p>}
    </div>
    <div className="row table-pagination">
      <span role="status">{matching.length ? start + 1 : 0}–{Math.min(start + state.size, matching.length)} de {matching.length}</span>
      <button className="btn" type="button" disabled={!page} onClick={() => update({ page: page - 1 })}>Anterior</button>
      <span>Página {page + 1} de {pages}</span>
      <button className="btn" type="button" disabled={page >= pages - 1} onClick={() => update({ page: page + 1 })}>Siguiente</button>
    </div>
  </div>;
}
