# Piloto gratuito con suspensión por inactividad

La opción elegida es Render Free para Express y React, y Neon Free para PostgreSQL. El backend del PC y el publicado utilizan la misma base, rama y esquema de Neon. El navegador accede a Express; las credenciales de PostgreSQL permanecen en el servidor.

Render suspende el servicio después de 15 minutos sin tráfico. El siguiente acceso puede tardar aproximadamente un minuto. No configurar servicios de mantenimiento artificial de actividad. Una pestaña abierta que siga consultando la API cuenta como tráfico: cerrar Kanvia cuando termine su uso.

Neon Free no es una prueba de 30 días, pero tiene cuotas de almacenamiento, cómputo y transferencia. Consultar el consumo durante el piloto, especialmente con diez personas y las consultas periódicas del tablero. No se garantiza que el uso de todo el equipo quepa en esas cuotas. Mantener ambos servicios en Free y revisar cualquier propuesta de cambio de plan antes de aceptarla. La IA conserva sus límites independientes.

## Conservar los datos actuales

1. Crear un proyecto Neon Free y una base de destino vacía. Elegir una ubicación estadounidense próxima a la región de Render. Guardar la conexión directa con SSL como secreto; no pegarla en Git ni en el chat.
2. Antes del traslado, cerrar las aplicaciones que escriben en la base local, crear un respaldo con `npm run backup -- C:/ruta-segura/kanvia.dump` y conservarlo fuera del repositorio. No borrar el volumen Docker actual.
3. Restaurar el volcado con un cliente PostgreSQL compatible en la base vacía de Neon, usando conexión directa, `pg_restore --exit-on-error --single-transaction --no-owner --no-privileges`. Comprobar primero que el esquema public no contenga tablas, vistas ni secuencias. Si el volcado incluye CREATE SCHEMA public, retirar únicamente el esquema vacío, sin CASCADE. No usar --clean ni ejecutar un reset.
4. Verificar cantidades y contenido de tablas de negocio y migraciones frente al origen. Mantener detenidas las escrituras durante esta comparación. Los scripts actuales de restauración e inventario usan Docker/SSH; no apuntarlos a Neon como si fueran compatibles con una URL remota.
5. Con la conexión de Neon configurada únicamente en el proceso de mantenimiento, ejecutar `npm run db:migrate` y `npm run restore:revoke`. Se conservan cuentas, contraseñas e historial, y se invalidan las sesiones y tokens restaurados. Emitir un token nuevo de Automatización desde Administración después del traslado.
6. Publicar y conectar el PC después de verificar los datos. La base local queda como respaldo, sin continuar trabajando en dos copias independientes.

## Aplicación pública

Crear un Web Service Free desde el repositorio usando el Dockerfile o la plantilla `render.yaml`. Usar la dirección HTTPS gratuita de Render como APP_ORIGIN, sin barra final. Configurar DATABASE_URL con el endpoint directo de Neon, SSL y un límite pequeño de conexiones (ver `deploy/neon.env.example`). TRUST_PROXY=1, NODE_ENV=production y KANVIA_ENV=operational.

El contenedor aplica migraciones al iniciar. No iniciar el despliegue antes de terminar la restauración. Para la base migrada no hace falta INITIAL_ADMIN_PASSWORD: las credenciales existentes se conservan. Ese secreto solo se utiliza para una instalación nueva. Las claves de IA son opcionales y pueden omitirse si no se habilita el proveedor.

La comprobación de salud usa /live para evitar consultas periódicas a Neon. /ready sigue disponible para comprobar manualmente la conexión a la base. UV_THREADPOOL_SIZE=1 limita las operaciones nativas simultáneas para reducir la presión de memoria en la instancia pequeña.

No almacenar datos persistentes en el sistema de archivos de Render. No crear Render Postgres Free para este piloto: su base gratuita expira a los 30 días.

## Operar desde el PC

Copiar `deploy/neon.env.example` a `.env.remote`, sustituir la conexión por el secreto real de Neon y ejecutar `npm run build` y `npm run start:remote`. Abrir http://localhost:3001. No se necesita túnel SSH. La conexión saliente a PostgreSQL está cifrada y no requiere publicar puertos del PC.

Conservar `.env` y PostgreSQL Docker para desarrollo y pruebas. Nunca ejecutar pruebas ni reinicios de esquema contra Neon. Las protecciones existentes rechazan bases remotas y el entorno operational.

Las copias futuras deben obtenerse de Neon mediante conexión directa. Con Docker disponible y `.env.remote` configurado, ejecutar `npm run backup:cloud -- C:/ruta-segura/kanvia-fecha.dump`. El comando usa pg_dump 18 para la base PostgreSQL 18 del piloto, guarda el archivo en el PC y rechaza sobrescribir destinos existentes. Requiere acceso a la imagen oficial postgres:18-alpine. El respaldo Docker local deja de representar los datos vigentes después del cambio.

## Fuentes y estado

- [Render Free: suspensión, cuotas y caducidad de PostgreSQL](https://render.com/docs/free).
- [Neon Free: precio y cuotas vigentes](https://neon.com/pricing).

## Despliegue realizado

- Web: https://kanvia-starling27.onrender.com, Render Free en Virginia.
- PC: http://localhost:3001, con `.env.remote` y `npm run start:remote` contra la misma base Neon. El proceso local necesita estar iniciado cuando se utilice esta dirección.
- Base: Neon Free en AWS US East 1, rama production, esquema public, PostgreSQL 18.7.
- Se restauró la copia del origen con las seis migraciones existentes. La comparación de cantidades y SHA-256 del contenido ordenado de las 16 tablas de negocio y migraciones coincidió antes de habilitar escrituras: 16 tableros, 305 tarjetas, 342 eventos, 9 responsables y 4 clientes.
- Las sesiones restauradas se invalidaron y los tokens API anteriores se revocaron. Se conservan usuarios, contraseñas e historial. Automatización necesita un token nuevo emitido desde Administración.
- Se guardaron copias antes y después del traslado en `C:/Users/User/Documents/Kanvia-backups`. El volcado de Neon se comprobó con pg_restore 18 y contiene las 18 tablas, incluidas las de autenticación.
- Se comprobó la interfaz pública, /live y /ready con HTTP 200, /api/snapshot y /api/auth/me con HTTP 401 sin sesión, y HTTP 403 al intentar iniciar sesión desde un origen distinto. La compilación del frontend terminó correctamente.
- El contenedor local de la aplicación que usaba la base Docker quedó detenido para evitar escrituras en una segunda copia. El volumen de origen se conserva. No ejecutar `docker compose up app` para operar el piloto: usar `npm run start:remote`.

El acceso público puede demorarse al despertar de la suspensión. Cerrar las pestañas de Kanvia al terminar evita que las consultas periódicas mantengan actividad. Oracle se conserva como alternativa, sin activar recursos de pago.
