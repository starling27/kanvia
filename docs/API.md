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

Las horas tienen hasta dos decimales. Su suma no supera totalHours. assignments puede estar vacío. Todos los IDs deben existir y la etapa y el carril deben pertenecer al tablero. El servicio también puede usar estas dos rutas.

POST /cards/ID/move recibe columnId y version; opcionalmente clearAssignees (booleano, false por defecto) y laneId. Al cambiar de columna, clearAssignees=true retira las asignaciones; false conserva personas y horas, reiniciando fechas y cumplimientos de la etapa. El historial conserva el estado anterior y registra el nuevo con su autor. Documentación puede tomar esta decisión solo sobre una tarjeta asignada. Solo ADMIN o SERVICE pueden cambiar de carril. Una versión obsoleta recibe 409 sin retirar responsables.
POST /cards/ID/notes recibe text de hasta 10000 caracteres.
POST /cards/ID/archive recibe archived (booleano) y version. Administración y cuenta de servicio.

Una versión desactualizada recibe 409. Consultar de nuevo la tarjeta y dejar que el usuario decida si aplica el cambio. Un intento rechazado no genera eventos ni alertas.

## Cuenta de servicio

El token de servicio gestiona tableros y tarjetas. Además de crear, editar, mover y anotar tarjetas puede usar POST /boards, PUT /columns/ID/wip, GET /alerts, POST /cards/ID/archive, POST /admin/boards/ID/columns, POST /admin/boards/ID/lanes, PATCH /admin/structure/TYPE/ID y POST /admin/structure/TYPE/ID/archive (solo boards, columns y lanes), GET /admin/archive y POST /admin/assignments/ID/complete.

Usuarios, clientes, responsables, token de servicio, IA, recomendación e importación siguen reservados a ADMIN.

## Administración

POST /boards recibe name, columns y lanes (nombres). Admite type (PRIMARY por defecto, o SECONDARY) y jira (código opcional de hasta 80 caracteres, normalizado a mayúsculas). columns acepta nombres o elementos {name, stageType}. stageType: OTHER, BACKLOG, IN_PROGRESS, BLOCKED, DONE. El valor por defecto OTHER evita inferir significados por la posición. JIRA relaciona por igualdad del código las tarjetas generales con los tableros secundarios, sin mover ni duplicar tarjetas.
POST /people recibe name, color, kind (REAL por defecto o VIRTUAL) y opcionalmente weeklyHours. Un virtual debe omitir weeklyHours.
POST /clients recibe name y color.
PUT /columns/ID/wip recibe wipLimit (entero positivo o null).
GET /alerts devuelve el historial de alertas, para ADMIN y la cuenta de servicio.

Las siguientes rutas usan el prefijo /admin y requieren ADMIN, salvo las indicadas en Cuenta de servicio.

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
GET y PUT /ai consultan y guardan enabled, provider (openai, google, groq u ollama), model, remainingCalls y maxOutputTokens. Groq requiere GROQ_API_KEY en el servidor y el identificador del modelo en model. En el laboratorio se usa LAB_MODEL=groq:llama-3.3-70b-versatile. Ollama usa OLLAMA_BASE_URL. La configuración se comparte en la base y cada servidor necesita sus propias credenciales.

## Patrones agénticos

Detalle de cada caso en backend/agentic/. Ambas rutas son solo para ADMIN y responden con reglas; el modelo se llama únicamente con {"explain": true}. La respuesta incluye aiUsed, explanation (texto del modelo o null), aiNote (por qué no hubo explicación) y trace.

POST /cards/ID/recommend analiza una tarjeta sin asignación. Devuelve candidates y analysis. La confirmación usa la ruta habitual de edición de tarjeta con su versión.

POST /boards/ID/analyze, solo tableros SECONDARY. Devuelve las métricas de avance (generatedAt, board, progress, basis, totalCards, doneCards, totalHours, doneHours, estimatedCards, unknownStages, blockedCards, overdueCards, cards), risk (level, summary, findings) y analysis. progress es el porcentaje de horas de tareas DONE si todas tienen horas positivas; si no, el porcentaje de tareas DONE, según basis. Un tablero vacío devuelve null. No hay avance parcial inventado.

La explicación con IA reserva una llamada de la cuota, y otra solo si el informe no supera las verificaciones. No cambia tarjetas ni responsables.

POST /agentic/ask, solo administración. Recibe question (3 a 500 caracteres). Devuelve explanation, evidence (tarjetas consultadas), aiUsed, aiNote y trace. Cada paso del agente descuenta una llamada; máximo 5.

POST /cards/ID/diagnose, solo administración. Investiga por qué está detenida una tarjeta no terminada. Devuelve diagnosis (causa, hechos, explicacion, evidencias, accion) o null, path (tarjetas leídas), aiUsed, aiNote y trace. Cada paso descuenta una llamada; máximo 15. Ninguna de las dos rutas modifica datos.

## Errores

400 indica datos inválidos. 401 requiere autenticación. 403 deniega permisos. 404 indica recurso no disponible. 409 informa un conflicto de versión o de estado. 500 informa un fallo interno. Las respuestas incluyen error como texto. Nunca reintentar escrituras ciegamente.
\nLos campos explanation y explicacion de los patrones pueden traer Markdown.\n
