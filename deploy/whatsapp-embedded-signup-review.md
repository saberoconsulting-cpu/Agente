# Revisión de WhatsApp Embedded Signup

Fecha: 2026-11-17. Alcance: código local y configuración de producción del repositorio.
Implementación desplegada por el usuario el 2026-11-17 y comprobada después contra
el sitio público. Inicio y planes devuelven HTTP 200; salud y disponibilidad de base
devuelven HTTP 200; inicio de sesión y consulta de propietario funcionan. La API de
WhatsApp devuelve el Configuration ID esperado, `enabled=true` y `missing=[]`.
Google sigue conectado. La empresa `saberoconsulting` no tiene aún números vinculados.
El alta y la mensajería real con dos números siguen pendientes por falta de números
de prueba, según lo indicado por el usuario. No se certifica todavía ese paso.

## Configuración

- Aplicación: `1086951707051587`.
- Configuración «Sabero WhatsApp»: `1813565349855807`.
- Guardada como `WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID` en `backend/.env.production`.
- `docker-compose.production.yml` carga ese archivo en backend y worker. Un reinicio
  simple no incorpora cambios de `env_file`: hay que recrear los contenedores con el
  procedimiento del despliegue. Los cambios de código también requieren reconstruir
  las imágenes correspondientes.

## Revisado y corregido

- El controlador exige una sesión de propietario; la empresa se obtiene de la sesión.
  El guard valida CSRF y establece el contexto de la base empresarial.
- El navegador usa `config_id` y solicita un código. El secreto y el intercambio del
  código se mantienen en el servidor. Solo se aceptan mensajes de orígenes HTTPS de
  Facebook; ahora se ignoran eventos si no hay una vinculación en curso.
- El backend valida token, aplicación emisora, permisos de gestión y mensajería,
  acceso al WABA y pertenencia del número al WABA, incluida paginación.
- Se rechaza una conexión detectada en otra empresa antes de suscribir la aplicación
  y guardar el token cifrado. La lista pública no devuelve tokens.
- La búsqueda de números entrantes recorre las bases de empresas activas y rechaza
  coincidencias ambiguas. Los números desconocidos ya no se asignan a la empresa por
  defecto; se conserva únicamente el número global configurado explícitamente.
- Una empresa cliente no puede usar las credenciales globales cuando falta la variable
  de propietario de plataforma: se usa `COMPANY_ID` como propietario por defecto.
- La configuración pública informa que falta el secreto si no existe, sin revelarlo.
- Una conexión revocada ya no se describe como conectada al refrescar la pantalla.

## Flujos de Embedded Signup v5

| Escenario | Selección en Meta | Paso en Sabero |
| --- | --- | --- |
| Número nuevo | Seleccionar el portafolio y verificar el número nuevo por SMS o llamada | Activar con un PIN de seis dígitos si Meta indica que el número está pendiente |
| Coexistence | Conectar la cuenta existente de WhatsApp Business y confirmar desde el teléfono | Comprobar la activación de Cloud API. El historial previo de la app se queda en la app y Sabero procesa los mensajes entrantes nuevos |
| WAME | Compartir la cuenta propietaria del número. Meta proporciona la cuenta de mensajería del socio | Comprobar enrutamiento en Sabero y configurar en Meta Business Suite qué proveedor atiende cada entrada. Revisar método de pago y plantillas de la cuenta de mensajería |
| Migración del modelo anterior | En el portafolio propietario, seguir el flujo de Meta con el mismo número y la cuenta de destino. Coordinar con el proveedor el PIN previo si Meta lo exige | Completar la activación con un PIN si Meta deja el número pendiente |
| Reconexión | Elegir el número ya autorizado o vinculado y volver a conceder los permisos | El identificador de la conexión y las conversaciones de Sabero se conservan cuando Meta devuelve el mismo ID del número |

Meta toma la decisión de elegibilidad durante su flujo. El modelo WAME comparte
la cuenta propietaria del número y mantiene los demás proveedores. La interfaz
ofrece **Comprobar enrutamiento** para consultar los roles de Sabero. Cuando Meta
tiene varios proveedores y el enrutamiento está desactivado, todos pueden
recibir mensajes.

El backend usa el ID de mensajería para suscribir el webhook, gestionar plantillas
y seleccionar la cuenta al enviar cuando Embedded Signup lo proporciona. El ID
del número sigue siendo la clave de entrada de webhooks y de las respuestas
automáticas. Meta entrega el ID primario de WhatsApp (WAAC) en una fase posterior
de su lanzamiento. Las conversaciones de Sabero se conservan en la empresa y
la conexión se actualiza por empresa e ID del número.

## Comprobaciones en producción

1. En Facebook Login for Business, confirmar que la configuración activa tiene
   WhatsApp Cloud API, modo Live, dominios OAuth de Sabero y acceso avanzado
   a `whatsapp_business_management` y `whatsapp_business_messaging`.
2. En WhatsApp > Configuración, confirmar el callback HTTPS
   `/api/v1/whatsapp/webhook`, el token de verificación, los campos `messages` y `account_update` y el
   secreto de la misma aplicación. Si se configura Embedded Signup, el backend
   exige la firma de Meta, aun cuando el entorno indique
   `WEBHOOK_SIGNATURE_REQUIRED=false`.
3. Completar los cinco escenarios con números de prueba elegibles y al menos
   dos empresas. Verificar autorización, mensaje entrante, respuesta desde el
   mismo número, recibo de entrega, plantillas y enrutamiento con dos socios.
   Las pruebas locales usan respuestas de Meta simuladas. El Administrador de
   WhatsApp requiere una sesión autorizada para esta comprobación.

- [Embedded Signup v5](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/version-5)
- [Coexistence](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users)
- [Onboarding en WAME](https://developers.facebook.com/documentation/business-messaging/whatsapp/account-model-evolution/onboarding)
- [Migración mediante Embedded Signup](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/support/migrating-phone-numbers-among-solution-partners-via-embedded-signup)
- [Enrutamiento](https://developers.facebook.com/documentation/business-messaging/whatsapp/conversation-routing/overview)
