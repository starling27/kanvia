# Kanvia: Oracle Always Free y base compartida

El piloto usa una VM Oracle con Kanvia, PostgreSQL 16 y Caddy. Diez personas acceden a la web HTTPS; Jefferson también puede ejecutar la misma versión de Kanvia en Windows y conectarla a PostgreSQL remoto por SSH. El servidor público funciona aunque el PC esté apagado.

```mermaid
flowchart LR
  equipo[Colaboradores] -->|HTTPS| proxy[DuckDNS + Caddy]
  proxy --> api[Kanvia en Docker]
  api --> db[(PostgreSQL en la VM)]
  pc[Kanvia local en Windows] -->|Túnel SSH autenticado| db
  pruebas[Pruebas locales] --> aislada[(PostgreSQL Docker aislado)]
```

## Coste y cuentas necesarias

Se eligió priorizar USD 0 con máximo total USD 5/mes. La configuración fija una única VM `VM.Standard.A1.Flex`, 2 OCPU, 12 GB de RAM y un disco de 50 GB. La oferta debe comprobarse en la consola y en el total de recursos de la cuenta, no solo en esta VM. Usa únicamente recursos marcados como Always Free; no dependas del crédito temporal ni actives Pay As You Go para resolver falta de capacidad.

Oracle puede no tener capacidad gratuita y puede recuperar servidores de poco uso. No hay SLA de disponibilidad en Always Free. Si la configuración no está disponible sin coste, detener el aprovisionamiento y revisar una alternativa con el usuario. Un presupuesto o una alerta no constituyen un límite duro de facturación.

El usuario debe completar personalmente los registros y verificaciones de Oracle y DuckDNS. No enviar contraseñas, tarjeta ni tokens en el chat. Fuentes: [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [condiciones de registro](https://www.oracle.com/cloud/free/faq/), [DuckDNS](https://www.duckdns.org/), [Caddy HTTPS](https://caddyserver.com/docs/automatic-https).

## 1. Preparar acceso e infraestructura

La carpeta [deploy/oracle](../deploy/oracle) define la infraestructura con Terraform. Requiere Terraform >= 1.6, autenticación OCI en `~/.oci/config` mediante una clave API propia, región de origen y OCID de un compartimento. Las claves API de OCI y la clave SSH de la VM son distintas.

Crear una clave SSH si aún no existe una dedicada. Guardar la privada en `.secrets` o en el directorio SSH del usuario, con permisos exclusivos. La pública `.pub` se entrega a Oracle. No sustituir claves existentes.

```text
ssh-keygen -t ed25519 -f .secrets/oracle_kanvia
```

Para automatizar un túnel con `BatchMode`, usar `ssh-agent` si la clave tiene contraseña. La configuración nunca desactiva la verificación del host SSH.

Copiar `deploy/oracle/terraform.tfvars.example` a `terraform.tfvars` en esa carpeta y completar región, compartimento, ruta de clave pública e IP pública del administrador con `/32`. Si cambia tu IP, actualizar esa regla. No se abre el puerto SQL a internet. Inicializar y revisar el plan:

```text
terraform -chdir=deploy/oracle init
terraform -chdir=deploy/oracle plan -out=kanvia.tfplan
```

Comprobar Always Free y cuota total en la consola antes de aplicar el plan revisado. Terraform evita reemplazar o destruir la VM automáticamente; una actualización de imagen Ubuntu no recrea el servidor. No retirar esa protección durante una actualización normal.

```text
terraform -chdir=deploy/oracle apply kanvia.tfplan
terraform -chdir=deploy/oracle output public_ip
```

`cloud-init.yaml` instala Docker y Compose v2, habilita Docker y añade las reglas HTTP/HTTPS al firewall del SO. La lista de seguridad OCI permite web a internet y SSH solo al CIDR del administrador. No asignar manualmente puertos 3000 o 5432 a internet. Comprobar la instalación con `sudo cloud-init status --wait` en la VM.

En el primer SSH, contrastar la huella del host con la que proporciona la consola/terminal serie de OCI. Después de verificarla, aceptar esa identidad para guardarla en `known_hosts`. Los scripts posteriores usan `StrictHostKeyChecking=yes`.

## 2. Preparar dirección y secretos

Registrar un subdominio disponible en DuckDNS. Guardar su token en `.secrets/duckdns-token.txt`; no incluirlo en argumentos ni Git. Con la IP de la VM:

```text
node scripts/duckdns.cjs nombre-elegido IP_PUBLICA .secrets/duckdns-token.txt
```

Clonar el repositorio en `/home/ubuntu/kanvia` en la VM. Para un repositorio privado, usar una clave de despliegue de solo lectura o la autenticación Git existente; no poner un token en la URL. Fijar el commit estable que se va a desplegar y conservarlo también en el PC.

En la VM, copiar `deploy/oracle.env.example` a `.env.oracle`. Definir `KANVIA_DOMAIN`, correo de certificados y un secreto SQL hexadecimal aleatorio de 32 bytes; el mismo secreto se usará en `.env.remote` del PC. Restringir `.env.oracle` a su propietario (`chmod 600`). Las claves IA son opcionales y permanecen como secretos del servidor; este proceso no habilita presupuesto IA.

Crear `.secrets/oracle.json` en el PC usando `deploy/remote.example.json`. Indicar `ubuntu@IP`, clave SSH privada y directorio remoto. El archivo identifica el destino de respaldos, inventario y túnel; no contiene la contraseña SQL.

## 3. Trasladar los datos actuales

Programar una breve pausa de escrituras. Cerrar la instancia operativa local durante la copia final; PostgreSQL local debe permanecer encendido. No abrir todavía la aplicación pública. El usuario sigue siendo administrador y se conservan contraseñas, responsables, tarjetas e historial.

Desde el PC, usando la configuración local original:

```text
npm run backup -- .secrets/migracion-final.dump
node scripts/db-inventory.cjs > .secrets/inventario-final.json
```

El volcado es consistente y binario. El inventario contiene recuentos y huellas SHA-256, sin publicar filas ni contraseñas. Se comparan las tablas de negocio y migraciones; sesiones y tokens se excluyen porque se invalidan al restaurar.

En la VM, iniciar únicamente PostgreSQL en el volumen nuevo:

```text
docker compose --env-file .env.oracle -f compose.oracle.yml up -d --wait database
```

Desde el PC, restaurar y comparar:

```text
npm run db:restore -- .secrets/migracion-final.dump --remote .secrets/oracle.json
npm run db:inventory -- --remote .secrets/oracle.json --compare .secrets/inventario-final.json
```

La restauración rechaza destinos con tablas, vistas o secuencias existentes; no ejecuta `--clean` ni elimina datos. Si falla, inspeccionar el destino antes de repetir. Al completar, invalida sesiones y tokens de API: volver a ingresar con la contraseña actual y emitir un nuevo token para el MCP desde Administración. La cuenta de Automatización y sus permisos se conservan.

## 4. Construir, migrar y publicar

En la VM, construir la imagen y ejecutar migraciones una vez con la aplicación aún detenida. `compose.oracle.yml` inicia el servidor directamente; no ejecuta migraciones en cada reinicio ni desde el PC:

```text
docker compose --env-file .env.oracle -f compose.oracle.yml build app
docker compose --env-file .env.oracle -f compose.oracle.yml run --rm --no-deps app npx prisma migrate deploy
docker compose --env-file .env.oracle -f compose.oracle.yml up -d --wait
```

Caddy emite el certificado cuando el DNS apunta a la VM y los puertos 80/443 son accesibles. Persiste certificados en su volumen y comprime respuestas. Verificar certificado público válido, login y permisos antes de comunicar la URL al equipo. `/live` comprueba el proceso; `/ready` y `/health` comprueban además PostgreSQL. El endpoint de salud no sustituye una prueba de uso autenticado.

La publicación no necesita una contraseña inicial: la restauración conserva la cuenta de Jefferson existente. No ejecutar `admin:initialize` ni `admin:recover` para una migración normal.

## 5. Operar desde Windows con la misma base

Usar un checkout estable del mismo commit; el puerto 3001 distingue la instancia operativa del entorno de desarrollo. Copiar `deploy/remote.env.example` a `.env.remote`, introducir el secreto SQL de la VM y mantener `KANVIA_ENV=operational`.

En una terminal, iniciar el túnel:

```text
npm run tunnel -- .secrets/oracle.json
```

En otra terminal, generar Prisma y construir el frontal si no están preparados, e iniciar:

```text
npm run db:generate
npm run build:online
npm run start:remote
```

Abrir `http://localhost:3001`. El servidor local escucha solo en loopback. Las cookies HttpOnly locales pertenecen a localhost y la web pública mantiene cookies Secure; se inicia sesión por separado. La conexión SQL atraviesa el túnel cifrado. No modificar el `.env` de desarrollo ni iniciar el PostgreSQL local para esta modalidad. Si el túnel cae, el acceso local falla y debe restablecerse; las escrituras no se redirigen a una base alternativa. El equipo puede seguir usando la web pública.

## 6. Pruebas y validación

`npm test` usa PostgreSQL local en 54329. Los tests API se ejecutan en un esquema desechable; `KANVIA_ENV=operational`, las URLs remotas y el puerto del túnel quedan bloqueados para pruebas. Nunca retirar esa marca de `.env.remote` para probar datos reales.

```text
npm test
npm run test:deployment
```

La prueba de despliegue exige una imagen local `kanvia-proyecto-app:latest` construida con `docker compose build app`. Crea un proyecto Docker desechable con una copia de la base, verifica inventario, rechazo de sobrescritura, HTTPS local, compresión y diez usuarios simultáneos. Borra únicamente sus propios contenedores y volúmenes. Los dumps de prueba quedan en `work/`, excluidos de Git. Esta prueba no acredita capacidad Oracle ni un certificado público: esos puntos se verifican al publicar.

Validar en la nube con datos reales: ver las mismas tarjetas desde ambos accesos, crear una nota y mover una tarjeta de prueba, comprobar permisos y rechazo de versiones antiguas, reiniciar los servicios y confirmar persistencia. Comprobar que el acceso público sigue funcionando con el PC apagado. Medir memoria, CPU, tráfico y uso de recursos en OCI. No abrir a colaboradores si fallan estas verificaciones.

## 7. Copias, actualizaciones y recuperación

Desde el PC, realizar copias manuales regulares y antes de cada actualización:

```text
npm run backup -- .secrets/copia-fecha.dump --remote .secrets/oracle.json
```

Conservar una copia fuera de la VM; disponer solo del volumen del servidor no cubre su pérdida. Los respaldos contienen datos y hashes de contraseñas: no compartirlos ni registrarlos en Git. La automatización futura puede invocar el mismo comando cuando se elija un destino independiente.

Para actualizar: respaldar, fijar el nuevo commit en ambas instancias, detener temporalmente la app, construir, ejecutar migraciones controladas y levantar nuevamente. No ejecutar `terraform destroy`, `docker compose down -v` ni restauraciones con `--clean` durante una actualización.

La vuelta a una versión anterior requiere comprobar compatibilidad con el esquema. Si hay que restaurar, usar una base o volumen vacío independiente, comparar inventario y orientar ambos backends a esa misma base. No volver a escribir sobre la copia local previa al traslado: después de publicar, la base en nube es la fuente de verdad. Las escrituras posteriores a la última copia manual pueden perderse en una recuperación; el piloto conserva esa limitación.
