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

POST /cards/ID/move recibe columnId y version. Conserva el carril y vacía las fechas si cambia la columna.
POST /cards/ID/notes recibe text de hasta 10000 caracteres.
POST /cards/ID/archive recibe archived (booleano) y version. Solo administración.

Una versión desactualizada recibe 409. Consultar de nuevo la tarjeta y dejar que el usuario decida si aplica el cambio. Un intento rechazado no genera eventos ni alertas.

## Administración

POST /boards recibe name, columns (nombres) y lanes (nombres).
POST /people recibe name, color y opcionalmente weeklyHours.
POST /clients recibe name y color.
PUT /columns/ID/wip recibe wipLimit (entero positivo o null).
GET /alerts devuelve el historial de alertas, solo para ADMIN.

Las siguientes rutas usan el prefijo /admin y requieren ADMIN.

GET y POST /users consultan y crean cuentas. El alta recibe username, name, password temporal, role (ADMIN o DOCUMENTATION) y personId (ID o null).
PATCH /users/ID modifica active, role o personId.
PUT /people/ID recibe name, color, weeklyHours y clientIds para actualizar capacidad y especialización.
PUT /clients/ID recibe name y color.
POST /boards/ID/columns y POST /boards/ID/lanes reciben name y color.
PATCH /structure/TYPE/ID recibe name o position. TYPE es boards, columns o lanes.
POST /structure/TYPE/ID/archive recibe archived. Incluye people además de los tipos anteriores.
GET /archive consulta registros archivados.
POST /assignments/ID/complete recibe completed.
GET /import informa available. POST /import recibe la copia JSON de Kanvia 1.x. El servidor rechaza la operación si hay datos.
POST /service-token genera y reemplaza el token de Automatización y devuelve token una sola vez. DELETE /service-token lo revoca.
GET y PUT /ai consultan y guardan enabled, provider (openai o google), model, remainingCalls y maxOutputTokens.

## Recomendación

POST /cards/ID/recommend, solo ADMIN, analiza una tarjeta sin asignación. Devuelve candidates, analysis y aiUsed. Los candidatos incluyen capacidad, carga asignada y coincidencias con clientes. La confirmación usa la ruta habitual de edición de tarjeta con su versión.

## Errores

400 indica datos inválidos. 401 requiere autenticación. 403 deniega permisos. 404 indica recurso no disponible. 409 informa un conflicto de versión o de estado. 500 informa un fallo interno. Las respuestas incluyen error como texto. Nunca reintentar escrituras ciegamente.
