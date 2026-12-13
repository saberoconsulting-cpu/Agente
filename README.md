# SABERO AI

Agente comercial con backend NestJS, panel Next.js y plataforma de empresas.

## Ejecutar en local

Requiere Node.js 22+, Docker Desktop y las dependencias instaladas de `backend`,
`frontend` y `platform`. Las credenciales locales se configuran como `ADMIN_EMAIL`
y `ADMIN_PASSWORD` en `backend/.env`.

Desde `platform`, en PowerShell:

```powershell
node src/local.mjs up-agent
node src/local.mjs check-agent
```

Panel: http://127.0.0.1:5173. API: http://127.0.0.1:3001/api/v1.
El arranque configura bases locales persistentes y conserva copias de los archivos
de entorno anteriores. Más información en [platform/README.md](platform/README.md).

## Verificación

### Avisos móviles de solicitudes de reunión

El botón **Activar avisos móviles** aparece a propietarios y administradores en el menú del tablero. Cada integrante debe activarlo en su propio dispositivo. En iPhone, primero debe añadir SABERO a la pantalla de inicio y abrirlo desde allí. Después de cada mensaje del cliente, la clasificación comercial detecta si pidió o aceptó explícitamente una llamada, cita o reunión; entonces envía un aviso una vez por conversación. La detección no modifica la respuesta de la IA ni el proceso de agenda.

Antes de desplegar, genera las claves VAPID con `node -e "console.log(require('web-push').generateVAPIDKeys())"` desde `backend`. Configura `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` (`mailto:` con un correo propio) en el entorno del backend. Mantén la clave privada fuera del repositorio y conserva el mismo par de claves en futuros despliegues. Aplica la migración `0009_mobile_push` antes de iniciar el backend. El sitio debe servirse por HTTPS.

### Recuperación de contraseña

En el login, **Olvidé mi contraseña** permite solicitar un código de seis dígitos
por correo y elegir una nueva contraseña. El código vence en diez minutos, tiene
cinco intentos como máximo y solo puede utilizarse una vez. Los reenvíos tienen
una espera mínima de un minuto y un límite por cuenta e IP.

Configurar `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` y `BREVO_SENDER_NAME` en el entorno
del backend, utilizando una clave API válida y un remitente autorizado de Brevo.
Aplicar la migración `0004_password_recovery` antes de iniciar la nueva versión.
Los errores del proveedor se registran sin conservar códigos ni credenciales.
La respuesta pública no revela si una cuenta existe.

En **Configuración → Accesos → Cambiar mi contraseña**, cada usuario puede actualizar
su propia contraseña verificando la actual. Tanto el cambio como la recuperación
cierran las sesiones existentes y obligan a iniciar sesión de nuevo. Recuperar una
contraseña no aprueba solicitudes ni habilita usuarios inactivos.

### Compilación y pruebas

```powershell
# Desde backend
node node_modules/@nestjs/cli/bin/nest.js build
node node_modules/jest/bin/jest.js --runInBand
# Desde frontend
node node_modules/next/dist/bin/next build
# Desde platform
node --test test/*.test.mjs
```

## Izipay para el alta de empresas

Para desarrollo, configura `IZIPAY_MODE=TEST` y completa `IZIPAY_USERNAME`,
`IZIPAY_PASSWORD_TEST`, `IZIPAY_PUBLIC_KEY_TEST` e `IZIPAY_HMAC_KEY_TEST` en
`platform/.env.runtime`. Reinicia la plataforma local y abre `/planes`. El
checkout incrustado usa la API REST de Mi Cuenta Web en USD. El resultado de
prueba se valida en el servidor con la firma HMAC de TEST, incluso en localhost.
Usa las tarjetas de prueba del Back Office de Izipay.

El registro inicia un cobro por el primer mes del plan en USD. Izipay confirma el
pago con una respuesta firmada.
La confirmación inicia automáticamente la creación de la empresa, su agente y el acceso
del propietario con la contraseña del registro. El panel muestra el avance y permite
reintentar la habilitación si falla.

En producción, usa `IZIPAY_MODE=PRODUCTION` y las credenciales de la API REST
`IZIPAY_USERNAME`, `IZIPAY_PASSWORD_PROD`, `IZIPAY_PUBLIC_KEY_PROD` e
`IZIPAY_HMAC_KEY_PROD`. El despliegue copia estas variables a
`platform/.env.runtime` desde `backend/.env.production` o desde el archivo privado
indicado en `IZIPAY_DEPLOY_ENV`. En el Back Office de Izipay, registra
`https://agente.saberoconsulting.com/api/v1/platform/izipay/notification` como URL
de notificación de fin de pago en producción, en la sección **API REST**.

Para tiendas que usan el formulario en redirección, configura `IZIPAY_SITE_ID`,
`IZIPAY_SIGNING_KEY` e `IZIPAY_RETURN_URL` y registra la misma URL de
notificación en la sección **API formulario V1/V2**.

## Preparar la primera entrega comercial

El arranque local y las pruebas automatizadas no certifican por sí solos el servicio en producción.
Antes de incorporar al primer cliente, registrar evidencia de estos pasos en el entorno de entrega:

- Dominio con HTTPS, proxy de la API y cookies de sesión funcionando.
- Alta de una empresa, aprobación de acceso e inicio de sesión de su propietario.
- Aislamiento entre dos empresas y permisos de propietario, administrador y usuario.
- WhatsApp con firma de webhook, recepción real, respuesta y traspaso a una persona.
- Proveedor de IA configurado, consumo registrado y comportamiento ante indisponibilidad.
- Google y documentos, si el cliente los contrata, con callback y permisos correctos.
- Cola y worker procesando trabajos y recuperándose tras un reinicio.
- Respaldo de bases y claves con restauración probada.
- Condiciones comerciales, privacidad, soporte y tratamiento de datos revisados para la entrega.

El endpoint de disponibilidad `/api/v1/health/ready` consulta PostgreSQL y no expone
credenciales. La comprobación de vida `/api/v1/health` solo verifica el proceso HTTP.
WhatsApp, Google, la plataforma y el proveedor de IA necesitan validación por separado.
