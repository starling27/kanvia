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

Las copias futuras deben obtenerse de Neon con pg_dump mediante conexión directa y guardarse fuera del proveedor. El respaldo Docker local deja de representar los datos vigentes después del cambio.

## Fuentes y estado

- [Render Free: suspensión, cuotas y caducidad de PostgreSQL](https://render.com/docs/free).
- [Neon Free: precio y cuotas vigentes](https://neon.com/pricing).

Preparación local realizada; esta guía no implica que las cuentas, la restauración o la publicación ya se hayan completado. Oracle queda como alternativa, sin activar recursos de pago.
