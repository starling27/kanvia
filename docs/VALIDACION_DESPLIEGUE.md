# Validación de la preparación de despliegue

Fecha de ejecución: 31 de diciembre de 2026 (UTC). Estas verificaciones se hicieron en el PC y Docker; no se creó una VM ni un dominio público porque el registro de la cuenta Oracle seguía pendiente.

| Verificación | Resultado |
| --- | --- |
| Terraform 1.17.3, proveedor OCI 7.32.0 | `init` y `validate` correctos; sin ejecutar `plan` con credenciales ni `apply` |
| API, permisos y patrones agénticos | 19 pruebas correctas, usando un esquema PostgreSQL desechable |
| Navegador | Suite actual completa correcta: autenticación, importación, tarjetas, permisos, tableros secundarios y asistencia simulada |
| Copia y restauración | Volcado binario del esquema público restaurado en otro proyecto Docker; recuentos y SHA-256 coincidentes en las 16 tablas de negocio/migraciones verificadas |
| Protección de datos existentes | Segundo intento de restauración rechazado por destino no vacío; sin `--clean` ni eliminación en cascada |
| Proxy | Caddy sirvió HTTPS local y comprimió `online.js` con gzip |
| Comprobación del proceso y base | `/live` y `/ready` respondieron correctamente |
| Arquitectura ARM64 | Imagen Docker construida; consulta real PostgreSQL con Prisma y hash/verificación Argon2 correctos bajo emulación ARM64 |
| Secretos | `.env.remote`, `.env.oracle`, claves, volcados, estado y planes Terraform excluidos de Git y del contexto Docker |

## Prueba de diez usuarios

Se usó una copia desechable de la base actual: 13 tableros, 274 tarjetas y 301 eventos. Diez sesiones autenticadas hicieron tres lecturas del snapshot cada una, con diez usuarios concurrentes. Las 30 respuestas fueron satisfactorias; el percentil 95 observado fue 347 ms y se transfirieron 43.348.410 bytes de JSON dentro de la prueba local.

Después de la prueba, los consumos observados fueron aproximadamente 142 MiB para la aplicación, 62 MiB para PostgreSQL y 17 MiB para Caddy. No son reservas de recursos ni máximos de memoria. Las sesiones de prueba y los contenedores/volúmenes de validación se eliminaron, sin escribir en las tablas operativas del origen.

La medición usa Docker Desktop en x86_64. La prueba ARM64 valida compatibilidad del software, no rendimiento en una VM Oracle. Tampoco reproduce latencia de internet, fallos prolongados, crecimiento del historial ni diez usuarios escribiendo simultáneamente durante una jornada. Se necesita una prueba en la VM antes de abrir el piloto.

## Pendiente de verificar en la nube

- Registro de Oracle y capacidad Always Free en la región de origen; coste y cuotas totales de la cuenta.
- Credenciales OCI, creación de VM y conectividad SSH con huella de host verificada.
- Nombre disponible en DuckDNS, resolución DNS y certificado HTTPS público. El certificado de la prueba Docker fue local.
- Conexión real de Windows por túnel SSH, conservación de datos al trasladar la copia final y operación desde ambos accesos.
- Persistencia tras reinicio, acceso del equipo con el PC apagado y recuperación de una copia independiente.

La guía ejecutable está en [Despliegue Oracle](DESPLIEGUE_ORACLE.md). El usuario conserva la contraseña actual al migrar; las sesiones y tokens MCP se invalidan y deben emitirse de nuevo después de restaurar.
