# Responsables virtuales

En **Responsables → Crear responsable**, el administrador elige Real o Virtual. Un virtual representa un equipo externo, por ejemplo QA u Operaciones. No es una cuenta de acceso y no tiene capacidad semanal, horas asignadas ni porcentaje. Puede tener compromisos y cumplimientos por etapa.

En **Configurar columna**, activar **Permitir responsables virtuales** para pruebas, bloqueos o resolución de dudas. La opción está desactivada inicialmente y no se admite en etapas de tipo Desarrollo (`IN_PROGRESS`). Una tarjeta puede quedar sin responsable en cualquier etapa.

Cada tarjeta admite varios reales o varios virtuales, nunca ambos. Para cambiar de tipo hay que retirar las asignaciones actuales. Las fechas son individuales y se reinician al cambiar de etapa. El historial conserva el equipo, su tipo y su fecha anteriores.

**Tarjetas sin responsable** incluye tarjetas vacías y tarjetas que solo tienen virtuales: ninguna tiene un desarrollador asignado. **Recomendar responsable** solo funciona en tarjetas sin ninguna asignación. Los virtuales nunca son candidatos ni consumen capacidad de desarrollo. Los análisis distinguen compromisos externos vencidos de compromisos de desarrolladores; la complejidad y el avance por etapas terminadas no cambian.

Al mover a una etapa incompatible, solo se puede confirmar retirar los virtuales o cancelar con la X. Al restaurar una tarjeta con equipos archivados o una etapa incompatible se requiere la misma confirmación explícita. Se bloquea archivar un virtual con tarjetas activas, cambiar su tipo mientras tiene asignaciones activas y quitar la admisión de virtuales a una columna que todavía los utiliza. Para convertir un responsable real en virtual también debe desvincularse su cuenta, incluso si está desactivada.

## Contrato de API

- `Person.kind`: `REAL` (predeterminado) o `VIRTUAL`, incluido en `/people` y `/snapshot`. Los eventos anteriores sin tipo se interpretan como reales.
- `POST /people`: `kind` opcional. Para virtuales, omitir `weeklyHours`; el servidor rechaza incluso cero.
- `PUT /admin/people/:id`: acepta `kind`; virtuales requieren `weeklyHours: null`. Se mantienen `name`, `color` y `clientIds` del contrato existente.
- `Column.allowVirtualAssignees`: booleano, falso por defecto. Se acepta en `POST /boards` dentro de cada columna, `POST /admin/boards/:id/columns` y `PATCH /admin/structure/columns/:id`. Desarrollo siempre lo conserva en falso.
- En `assignments`, virtuales requieren `hours: null` u omitir horas. Se conserva `dueDate` por responsable. La suma de horas reales mantiene sus reglas actuales.
- `POST /cards/:id/move`: conserva el contrato de versión y `clearAssignees`. Si la etapa no admite los virtuales actuales, responde `409`; la confirmación explícita envía `clearAssignees: true`.
- `POST /cards/:id/archive`: al restaurar acepta `columnId`, `laneId` y `clearVirtualAssignees` (falso por defecto). Una incompatibilidad virtual responde `409` con `code: VIRTUAL_RESTORE_REQUIRES_CLEAR`. Reintentar solo tras confirmación del administrador; `clearVirtualAssignees: true` retira exclusivamente virtuales. La versión obsoleta nunca aplica cambios.
- Las cuentas no pueden vincularse con un virtual mediante creación ni edición. No cambian los permisos de ADMIN, DOCUMENTATION o SERVICE.

## Migración y comprobación

`202701010001_virtual_responsibles` agrega campos con valores predeterminados: todos los responsables existentes quedan reales y todas las columnas conservan la admisión desactivada. No elimina ni transforma tarjetas, horas, fechas o eventos existentes. Tomar respaldo antes de aplicar `prisma migrate deploy` al entorno compartido.

Las escrituras de tarjetas toman un bloqueo transaccional compartido de políticas; los cambios de tipo, cuentas y estructura toman el exclusivo antes de otros bloqueos. Así no puede aprobarse simultáneamente una asignación incompatible con una modificación de catálogo o columna. Permanecen los bloqueos de columnas, las versiones de tarjeta y la reconciliación WIP existentes.

`npm test` ejecuta compilación, pruebas de API y concurrencia, y flujos de navegador, incluido `tests/virtual.cjs`. Se usan esquemas desechables en PostgreSQL local de Docker; nunca la base operativa de Neon.
