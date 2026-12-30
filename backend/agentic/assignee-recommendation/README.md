# Recomendación de responsable

- **Problema:** elegir a quién asignar una tarjeta sin responsable y con horas.
- **Patrón:** decisión determinista. No hay bucle: ordenar es aritmética sobre datos conocidos.
- **Código:** carga pendiente (excluye etapas `DONE`); orden por capacidad definida, coincidencias de cliente, semanas proyectadas `(pendiente + tarjeta) / capacidad` y tareas sin estimar.
- **Modelo (opcional):** una llamada que redacta la comparación respetando ese orden.
- **Límites:** no conoce disponibilidad, vacaciones ni habilidades. La asignación la confirma el administrador.
- **Ruta:** `POST /api/cards/:id/recommend` (ADMIN).
