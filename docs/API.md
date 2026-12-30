# API de Kanvia

Base /api. Todas las rutas salvo POST /auth/login requieren autenticación. Las solicitudes de navegador usan la cookie kanvia_session. Las escrituras por cookie requieren Origin igual a APP_ORIGIN. Un cliente del futuro MCP envía Authorization: Bearer TOKEN. Siempre usar HTTPS en producción.

## Autenticación

POST /auth/login recibe username y password. Emite cookie HttpOnly y devuelve id, name, role, personId y mustChangePassword.
GET /auth/me devuelve la cuenta vigente.
POST /auth/password recibe currentPassword y newPassword. La nueva debe tener entre 12 y 256 caracteres. Invalida sesiones existentes.
POST /auth/logout invalida la cookie actual.

## Consulta

GET /snapshot devuelve tableros, columnas, carriles, tarjetas, responsables, clientes e historial, sin hashes ni secretos.
GET /boards devuelve los tableros activos.
GET /people y GET /clients devuelven los catálogos.
GET /cards/ID/history devuelve los eventos ordenados.

## Tarjetas

POST /boards/BOARD/cards crea una tarjeta. PUT /boards/BOARD/cards/ID la edita.

El cuerpo contiene name, description, totalHours (número o null), columnId, laneId, assignments y clientIds. El campo opcional jira admite un código de hasta 80 caracteres o null. Omitir jira al editar conserva su valor, mientras que enviar null o una cadena vacía lo limpia. Cada assignment contiene personId, hours (número o null) y dueDate (YYYY-MM-DD o null). Para editar, incluir version. No enviar campos adicionales.

Las horas tienen hasta dos decimales. Su suma no supera totalHours. assignments puede estar vacío. Todos los IDs deben existir y la etapa y el carril deben pertenecer al tablero. El servicio puede usar estas dos rutas.

POST /cards/ID/move recibe columnId y version; opcionalmente clearAssignees (booleano, false por defecto) y laneId. Al cambiar de columna, clearAssignees=true retira las asignaciones; false conserva personas y horas, reiniciando fechas y cumplimientos de la etapa. El historial conserva el estado anterior y registra el nuevo con su autor. Documentación puede tomar esta decisión solo sobre una tarjeta asignada. Solo ADMIN o SERVICE pueden cambiar de carril. Una versión obsoleta recibe 409 sin retirar responsables.
POST /cards/ID/notes recibe text de hasta 10000 caracteres.
POST /cards/ID/archive recibe archived (booleano) y version. Solo administración.

Una versión desactualizada recibe 409. Consultar de nuevo la tarjeta y dejar que el usuario decida si aplica el cambio. Un intento rechazado no genera eventos ni alertas.

## Administración

POST /boards recibe name, columns y lanes (nombres). Admite type (PRIMARY por defecto, o SECONDARY) y jira (código opcional de hasta 80 caracteres, normalizado a mayúsculas). columns acepta nombres o elementos {name, stageType}. stageType: OTHER, BACKLOG, IN_PROGRESS, BLOCKED, DONE. El valor por defecto OTHER evita inferir significados por la posición. JIRA relaciona por igualdad del código las tarjetas generales con los tableros secundarios, sin mover ni duplicar tarjetas.
POST /people recibe name, color y opcionalmente weeklyHours.
POST /clients recibe name y color.
PUT /columns/ID/wip recibe wipLimit (entero positivo o null).
GET /alerts devuelve el historial de alertas, solo para ADMIN.

Las siguientes rutas usan el prefijo /admin y requieren ADMIN.

GET y POST /users consultan y crean cuentas. El alta recibe username, name, password temporal, role (ADMIN o DOCUMENTATION) y personId (ID o null).
PATCH /users/ID modifica active, role o personId.
PUT /people/ID recibe name, color, weeklyHours y clientIds para actualizar capacidad y especialización.
PUT /clients/ID recibe name y color.
POST /boards/ID/columns y POST /boards/ID/lanes reciben name y color. Las columnas aceptan además stageType.
PATCH /structure/TYPE/ID recibe name o position. TYPE es boards, columns o lanes. boards acepta también type y jira, y columns acepta stageType; los campos ajenos al tipo se rechazan.
POST /structure/TYPE/ID/archive recibe archived. Incluye people además de los tipos anteriores.
GET /archive consulta registros archivados.
POST /assignments/ID/complete recibe completed.
GET /import informa available. POST /import recibe la copia JSON de Kanvia 1.x. El servidor rechaza la operación si hay datos.
POST /service-token genera y reemplaza el token de Automatización y devuelve token una sola vez. DELETE /service-token lo revoca.
GET y PUT /ai consultan y guardan enabled, provider (openai o google), model, remainingCalls y maxOutputTokens.

## Recomendación

POST /cards/ID/recommend, solo ADMIN, analiza una tarjeta sin asignación. Devuelve candidates, analysis y aiUsed. Los candidatos incluyen capacidad, carga asignada y coincidencias con clientes. La confirmación usa la ruta habitual de edición de tarjeta con su versión.

## Análisis de proyectos

POST /boards/ID/analyze, solo ADMIN y tableros SECONDARY. Devuelve generatedAt, board, progress, basis, totalCards, doneCards, totalHours, doneHours, estimatedCards, unknownStages, blockedCards, overdueCards, cards, aiUsed y analysis. Las tarjetas incluyen versión, días naturales de antigüedad y etapa, días de ejecución observados en visitas IN_PROGRESS, compromisos históricos, notas, asignaciones y señales. Las tareas archivadas quedan fuera del alcance actual.

progress es el porcentaje de horas de tareas DONE sobre horas totales si todas tienen horas positivas; si faltan estimaciones se usa el porcentaje de tareas DONE sobre tareas activas y se indica basis. Un tablero vacío devuelve null. No hay avance parcial inventado. Las etapas OTHER requieren clasificación para completar la medición. Las fechas son de la etapa y se comparan por día UTC. Un compromiso completado o una tarea DONE no genera atraso actual.

El patrón de reflexión hace diagnóstico y revisión con rúbrica mediante el proveedor configurado. Reserva dos llamadas de la cuota, sin reintentos automáticos. Si no hay configuración, cuota, tareas, o el volumen excede 100000 caracteres, devuelve las métricas sin llamar al proveedor. Un fallo del proveedor conserva las métricas e informa la limitación. No cambia tarjetas, responsables ni valida justificaciones. El informe es una instantánea; el riesgo es estimativo y no una probabilidad calibrada ni una garantía de fecha final. El MCP sigue fuera del alcance.

## Errores

400 indica datos inválidos. 401 requiere autenticación. 403 deniega permisos. 404 indica recurso no disponible. 409 informa un conflicto de versión o de estado. 500 informa un fallo interno. Las respuestas incluyen error como texto. Nunca reintentar escrituras ciegamente.
