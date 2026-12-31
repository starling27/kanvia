# Kanvia 2

Kanvia evoluciona la base React de la versión 1.2 a una aplicación con Express, Prisma y PostgreSQL. Las tarjetas, sus formularios, arrastre, cálculos de reparto, línea de tiempo y flujo acumulado reutilizan los módulos originales.

## Ejecutar en este equipo

Para el piloto público gratuito con suspensión por inactividad y base compartida entre la web y tu PC, seguir [Despliegue Render + Neon](docs/DESPLIEGUE_RENDER_NEON.md). Conserva los datos actuales y utiliza la dirección HTTPS gratuita de Render. La [guía Oracle](docs/DESPLIEGUE_ORACLE.md) se conserva como alternativa.

Piloto publicado en https://kanvia-starling27.onrender.com. Para operar desde este PC con la misma base Neon, ejecutar `npm run start:remote` y abrir http://localhost:3001. `.env.remote` contiene la conexión privada; `.env` y Docker se conservan para desarrollo. No utilizar la copia Docker antigua para registrar cambios del piloto. `npm run backup:cloud -- C:/ruta-segura/kanvia-fecha.dump` respalda los datos actuales de Neon en el PC.

La instalación local está preparada con PostgreSQL en Docker. Desde esta carpeta ejecuta:

1. `docker compose up -d --build --wait`.
2. Abre http://localhost:3000.
3. Ingresa con el usuario `jefferson`. La contraseña temporal local está en `.secrets/initial-password.txt`. Al primer acceso debes cambiarla.
4. Crea responsables y clientes. En Administración puedes crear cuentas de Documentación y vincularlas a un responsable.

Las claves, .env y .secrets están excluidos de Git y del paquete ZIP. Automatización recibe su token desde Administración, donde puedes emitirlo, reemplazarlo o revocarlo. El secreto se muestra una sola vez.

## Nueva instalación

Requiere Node.js 24 o Docker y Compose. Copia .env.example a .env y sustituye la contraseña de PostgreSQL por un secreto aleatorio. Mantén el mismo valor codificado para la conexión DATABASE_URL. Ejecuta `npm ci`, `npm run db:generate`, `npm run build` y `npm run db:migrate` si trabajas sin el contenedor de aplicación.

Para activar a Jefferson, define KANVIA_ADMIN_PASSWORD_FILE con la ruta de un archivo de contraseña y ejecuta `npm run admin:initialize`. La migración crea las identidades sin contraseñas. El comando de inicialización funciona una sola vez. `npm run admin:recover` restablece la contraseña con el mismo mecanismo e invalida las sesiones de Jefferson.

En Render, configura INITIAL_ADMIN_PASSWORD como secreto inicial. Se utiliza solamente cuando la cuenta todavía no tiene contraseña. Retíralo después de activar la cuenta. Las actualizaciones conservan las cuentas y credenciales existentes.

## Roles

- Administrador puede crear y configurar tableros, columnas, carriles, responsables, clientes y cuentas. También edita, documenta, archiva y restaura tarjetas.
- Documentación consulta todos los tableros. Solo añade notas y cambia la etapa de las tarjetas actualmente asignadas a su persona vinculada.
- Servicio consulta, crea y edita tarjetas, incluidas las asignaciones, clientes y horas. Puede moverlas y añadir notas. También gestiona tableros: los crea, añade, renombra y reordena etapas y carriles, fija el WIP, consulta alertas, archiva y restaura, y confirma cumplimientos. La gestión de cuentas, tokens, clientes, responsables, IA e importación queda protegida por el servidor.

Los porcentajes usan las horas totales de la tarjeta. Las fechas pertenecen a la etapa actual y quedan vacías después de un cambio de columna. Las tarjetas sin responsables están permitidas en cualquier columna. El historial conserva las asignaciones anteriores, el autor y los cambios.

## Tableros principales y secundarios

Al crear un tablero se elige Principal (daily del equipo) o Secundario (detalle técnico del proyecto). El JIRA opcional del tablero enlaza con las tarjetas generales del mismo código. La interfaz permite navegar entre la tarjeta general y el tablero técnico. El código se normaliza a mayúsculas; los tableros existentes conservan sus datos y pasan a ser principales.

Los secundarios se crean con Por iniciar, En desarrollo, Bloqueado y Terminado. Cada columna tiene un significado configurable independiente del nombre y del orden. Al configurar un tablero existente como secundario, clasifica sus etapas para medir el avance. No se imponen responsables por columna: se admite que una tarea esté sin asignar en cualquier etapa.

El botón Analizar proyecto y la sección Patrones agénticos muestran métricas y nivel de riesgo calculados con reglas, sin gastar cupo. Explicar con IA añade un informe verificado por código. El porcentaje corresponde a horas de tareas terminadas frente al total; si falta alguna estimación usa conteo de tareas y lo indica. El informe usa notas, fechas por etapa, bloqueos, historial y días naturales; no inventa porcentajes parciales ni garantiza fechas de entrega. Las tarjetas archivadas se excluyen del alcance vigente. Cambiar el alcance puede cambiar el porcentaje.

Al mover una tarjeta con responsables a otra etapa, la interfaz pregunta si se limpian o se conservan. Las fechas y cumplimientos se reinician para la etapa nueva; la línea de tiempo conserva lo anterior. Cerrar la pregunta con la X cancela el movimiento. El filtro Tarjetas sin responsable se combina con búsqueda y cliente.

## Concurrencia y archivo

Cada edición o movimiento incluye la versión conocida de la tarjeta. Una versión obsoleta recibe HTTP 409 y conserva el borrador abierto en la interfaz. Los cambios aceptados registran el evento en la misma transacción. Las notas se añaden independientemente.

El WIP cuenta las tarjetas activas de todos los carriles sin depender de filtros. La sobrecarga permite trabajar, resalta el encabezado y mantiene una alerta activa por columna. El panel de alertas está reservado a administración. Archivar y restaurar conserva la historia y recalcula la carga. Para retirar una columna o un tablero, traslada o archiva primero sus tarjetas activas.

## Importar Kanvia 1.x

Administración permite elegir un JSON y revisar sus cantidades antes de confirmar. El servidor valida el formato y requiere una instalación limpia con las dos cuentas iniciales. La importación es transaccional, conserva IDs, fechas e historial y se habilita una sola vez. Los responsables importados no crean cuentas. Si hay varias copias, consolida una única copia de referencia antes de importar.

## Asistencia dentro de la tarjeta

Configura OPENAI_API_KEY, GOOGLE_GENERATIVE_AI_API_KEY u OLLAMA_BASE_URL (modelo local, sin clave) únicamente en el servidor. Administración permite elegir proveedor, modelo, máximo de tokens de respuesta y cantidad de ejecuciones autorizadas. El estado inicial es deshabilitado, con cupo cero.

También está disponible **Ollama (local)** mediante `ollama-ai-provider-v2`, el mismo proveedor usado en agentic-patterns. En el PC operativo, `.env.remote` puede definir `OLLAMA_BASE_URL=http://127.0.0.1:11434/api` y `OLLAMA_TIMEOUT_MS=120000`. En Administración → Asistencia agéntica, elegir Ollama, indicar un modelo instalado (por ejemplo `gemma4:e2b`), habilitar la IA y asignar llamadas autorizadas. No requiere API key. El plazo mayor admite la carga inicial del modelo; las llamadas siguen limitadas y no se reintentan automáticamente.

El proveedor y modelo se guardan en la base compartida. Si se elige Ollama, las explicaciones se ejecutan desde Kanvia local en http://localhost:3001; Render no accede al Ollama del PC y mantiene las respuestas deterministas. En producción Ollama solo se habilita si ese backend tiene OLLAMA_BASE_URL configurado. Para una instalación de desarrollo con Docker, usar `http://host.docker.internal:11434/api` como dirección del host, con Ollama accesible desde el contenedor. No publicar el puerto de Ollama en Internet.

Después de verificar cuota gratuita o créditos disponibles, habilita un cupo conservador. La recomendación y el riesgo se responden con reglas sin consumir cupo; Explicar con IA usa el SDK de Vercel, reserva cada llamada de forma atómica y no reintenta. El límite local de ejecuciones no equivale a un límite de facturación del proveedor. Verifica los créditos en su consola.

Sin cuota o clave disponible se muestra la carga calculada y el motivo de la pausa. Un fallo del proveedor no afecta al tablero. El administrador confirma siempre la asignación, sus horas y la fecha. Kanvia no envía cambios automáticos.

## Pruebas

`npm test` compila la interfaz, ejecuta las pruebas de API y las de navegador. PostgreSQL debe estar disponible. La prueba de navegador crea un esquema PostgreSQL aislado, aplica las migraciones, importa 14 tarjetas de ejemplo y elimina el esquema al finalizar. Simula el proveedor de IA para comprobar la herramienta sin gastar créditos.

Las pruebas API también crean un esquema desechable. `KANVIA_ENV=operational`, las bases remotas y los túneles quedan bloqueados para pruebas; usa PostgreSQL de desarrollo en localhost:54329.

`npm run test:deployment` verifica la configuración Oracle en otro proyecto Docker, con copia y restauración, comparación de inventario, HTTPS local, compresión y diez usuarios. Requiere una imagen local creada con `docker compose build app`. Los resultados y límites de la verificación están en [Validación del despliegue](docs/VALIDACION_DESPLIEGUE.md).

## Despliegue

Dockerfile construye una imagen con frontend y API. compose.yaml levanta aplicación y PostgreSQL con almacenamiento persistente. La base está publicada solo en localhost:54329 y la aplicación en localhost:3000.

render.yaml sirve como plantilla para Render gratuito. Crea PostgreSQL en Neon y configura DATABASE_URL con SSL, APP_ORIGIN con la URL HTTPS pública, TRUST_PROXY=1 e INITIAL_ADMIN_PASSWORD como secreto de primera instalación. Las claves de IA son opcionales. Render construye el Dockerfile y aplica migraciones al arrancar. Los proveedores gratuitos tienen cuotas y pueden suspenderse por inactividad o consumo. No se ha publicado una instancia en tus cuentas de nube.

## Respaldo y restauración

Desde esta carpeta, `npm run backup -- C:/ruta-externa/kanvia.dump` crea una copia binaria sin sobrescribir un archivo existente. Guarda la copia fuera del servidor y otra antes de actualizar una instalación con datos.

Para restaurar, detén la aplicación y prepara PostgreSQL vacío. Ejecuta pg_restore con --exit-on-error, --single-transaction y --no-owner sobre la base de destino. Configura DATABASE_URL y aplica las migraciones pendientes. Ejecuta `npm run restore:revoke` antes de admitir tráfico para invalidar cookies y tokens restaurados. Verifica cuentas, tarjetas y eventos. Replica los secretos de configuración por separado.

El comando de respaldo puede programarse con cron o con el programador de tareas al ampliar el piloto.

## Organización

- frontend/online.jsx conecta la interfaz React con la API. app.jsx, drag.js y analytics.jsx conservan componentes y comportamiento de la base original.
- allocation.js e history.js contienen cálculos compartidos de reparto y tiempo.
- backend/application/cards.js implementa los casos de uso de tarjetas y las transacciones.
- backend/auth.js y server.js gestionan autenticación, HTTP y errores.
- backend/admin.js, import.js y snapshot.js proporcionan administración, importación y consultas.
- backend/agentic/ reúne los casos de uso de patrones agénticos (reglas, verificación y modelo opcional).
- prisma/ contiene esquema y migraciones versionadas.
- docs/API.md documenta los contratos para clientes HTTP y el futuro MCP.
