# TikTok for Business en SABERO AI CRM

## Estado de la integración

Esta versión incorpora la base multiempresa del Marketing API: inicio de autorización, `state` aleatorio y de un solo uso con vencimiento de 10 minutos, intercambio de código en el backend, token cifrado con `OAuthTokenCryptoService`, cuentas publicitarias autorizadas, selección de cuentas, consulta de campañas y comentarios de anuncios. La interfaz está dentro de **Conexiones**. También permite crear una campaña y anuncio de WhatsApp desactivados y activarlos mediante una segunda acción explícita del propietario.

No se ha validado una conexión real. La **Advertiser authorization URL** proporcionada por el usuario ya está configurada localmente. Para usarla en producción, las cinco variables deben estar también en `backend/.env.production` del servidor y debe desplegarse el código actualizado. El botón de conexión falla de forma explícita mientras falte alguna variable. No se deben presentar las funciones pendientes como operativas.

**Auditoría previa al despliegue:** [tiktok-predeploy-audit.md](tiktok-predeploy-audit.md). El propietario pidió habilitar la prueba real: la creación del borrador desactivado está disponible; activar entrega y gasto sigue requiriendo su confirmación explícita en la interfaz. El permiso Ads Management y la habilitación regional comunicados por el propietario deben comprobarse con una cuenta real.

## Variables de entorno del backend

```env
TIKTOK_APP_ID=<ID de la aplicación>
TIKTOK_APP_SECRET=<secreto solo en el servidor>
TIKTOK_REDIRECT_URI=https://agente.saberoconsulting.com/auth/tiktok/callback
TIKTOK_API_BASE_URL=https://business-api.tiktok.com/open_api/v1.3
TIKTOK_ADVERTISER_AUTH_URL=https://business-api.tiktok.com/portal/auth?app_id=7718545075177734151&state=your_custom_params&redirect_uri=https%3A%2F%2Fagente.saberoconsulting.com%2Fauth%2Ftiktok%2Fcallback
```

La URL anterior fue proporcionada para la aplicación Sabero AI CRM. El backend sustituye `your_custom_params` por un `state` aleatorio, temporal y de un solo uso. Comprueba que el App ID y `redirect_uri` coincidan con los de la aplicación antes de habilitar la conexión. Conserva `OAUTH_TOKEN_ENCRYPTION_KEY`: cambiarla sin rotar los tokens hace ilegibles las conexiones existentes. Nunca pongas el secreto en variables `NEXT_PUBLIC_*`.

La autorización se abre en una ventana emergente. El callback redirige esa ventana a `/tiktok/complete`, que avisa al CRM de origen y se cierra. El CRM consulta el estado guardado antes de mostrar la cuenta como conectada. Si el navegador bloquea la ventana, se indica al usuario cómo permitirla.

## Rutas internas de SABERO

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/api/v1/integrations/tiktok/auth-url` | Propietario: inicia autorización |
| GET | `/auth/tiktok/callback` | TikTok: devuelve código y `state` |
| GET | `/api/v1/integrations/tiktok/status` | Estado y cuentas, sin tokens |
| POST | `/api/v1/integrations/tiktok/accounts` | Propietario: selecciona cuentas autorizadas |
| GET | `/api/v1/integrations/tiktok/campaigns` | Consulta paginada de campañas |
| GET | `/api/v1/integrations/tiktok/whatsapp-destinations` | Números conectados de la empresa |
| GET | `/api/v1/integrations/tiktok/ctm-event-sets` | Consulta eventos CTM del anunciante y número |
| GET | `/api/v1/integrations/tiktok/whatsapp-ads` | Anuncios WhatsApp creados por Sabero |
| POST | `/api/v1/integrations/tiktok/whatsapp-ads/draft` | Propietario: crear campaña y anuncio desactivados |
| POST | `/api/v1/integrations/tiktok/whatsapp-ads/publish` | Propietario: activar campaña y gasto tras confirmación |
| GET | `/api/v1/integrations/tiktok/comments` | Consulta de comentarios por grupo y fechas |
| POST | `/api/v1/integrations/tiktok/disconnect` | Propietario: revoca el token |

Las consultas verifican empresa y cuenta seleccionada antes de llamar a TikTok. Los ID externos se tratan como cadenas. La migración `0010_tiktok_marketing` crea las tablas de estado y conexión.

## Endpoints oficiales utilizados

| Endpoint TikTok v1.3 | Uso | Referencia oficial |
| --- | --- | --- |
| `/oauth2/access_token/` | Intercambiar `auth_code` por token | [Obtain an advertiser access token](https://business-api.tiktok.com/portal/docs/obtain-an-advertiser-access-token/v2.0), comparación v1.3/v2.0 |
| `/campaign/get/` | Listar campañas | [Migración a v1.3](https://business-api.tiktok.com/portal/docs/migrate-to-v1.3/v1.3) |
| `/comment/list/` | Consultar comentarios de anuncios | [Get comments](https://business-api.tiktok.com/portal/docs/get-comments/v1.3) |
| `/oauth2/revoke_token/` | Revocar acceso | [Guía de revocación](https://business-api.tiktok.com/portal/docs/how-to-connect-a-custom-agent-to-tiktok-social-mcp-server-as-a-developer/v1.3) |

TikTok indica que la URL de autorización del anunciante se obtiene desde **My Apps → Basic Information**; no se construye a mano. [Authorization](https://business-api.tiktok.com/gateway/docs/index?doc_id=1738373141733378).

## Permisos y límites

### Campañas hacia WhatsApp

TikTok documenta el flujo manual por Marketing API: `POST /campaign/create/` con `objective_type=LEAD_GENERATION`, `POST /adgroup/create/` con `promotion_type=LEAD_GEN_CLICK_TO_SOCIAL_MEDIA_APP_MESSAGE`, `messaging_app_type=WHATSAPP` y los campos `phone_region_code`, `phone_region_calling_code`, `phone_number`; finalmente `POST /ad/create/` con `call_to_action=SEND_MESSAGE`, identidad y video previamente autorizados. Para el destino WhatsApp, TikTok genera la URL de aterrizaje: no se debe pasar `landing_page_url`. [Guía oficial de anuncios de mensajería instantánea](https://business-api.tiktok.com/portal/docs/create-a-lead-generation-ad-with-optimization-location-as-instant-messaging-apps/v1.3).

La misma guía indica que la creación de estos anuncios está disponible generalmente para anunciantes registrados en 15 regiones APAC. Para anunciantes de otras regiones, incluido Perú, es una función **allowlist**: se debe solicitar habilitación al representante de TikTok. La optimización `CONVERSATION` también es allowlist; `CLICK` puede ser una alternativa según la cuenta. A partir del **1 de enero de 2027**, TikTok deja de admitir la creación de campañas Lead Generation del flujo manual heredado mediante `/campaign/create/`, `/adgroup/create/` y `/ad/create/` para las cuentas afectadas por Upgraded Smart+. [Campaign Management](https://business-api.tiktok.com/portal/docs/campaign-management/v1.3), [Enumerations](https://business-api.tiktok.com/portal/docs/enumerations-appendix/v1.3).

Sabero ahora muestra los números de WhatsApp Business **conectados en la misma empresa** y consulta el endpoint oficial `GET /ctm/message_event_set/get/` para el número y la cuenta publicitaria seleccionados. El número se envía a TikTok como dígitos, incluido el prefijo internacional. Esta comprobación requiere permiso efectivo CTM Event Management y un conjunto de eventos creado en TikTok Events Manager. [Get the message event sets for ad creation](https://business-api.tiktok.com/portal/docs/get-the-message-event-sets-for-ad-creation/v1.3).

El usuario informó que TikTok confirmó la habilitación para su cuenta de Perú. El flujo API ahora crea una campaña con `operation_status=DISABLE`, luego un grupo hacia el número conectado y un anuncio `SINGLE_VIDEO` con CTA `SEND_MESSAGE`. Requiere IDs de identidad, video, portada y ubicación ya disponibles en TikTok Ads Manager; la carga de videos y creación de audiencias no están habilitadas en Sabero porque los permisos Creative Management y Audience Management no están aprobados. El propietario revisa la configuración y pulsa **Crear borrador desactivado**. Solo la segunda acción **Publicar y activar gasto** habilita anuncio, grupo y, por último, campaña. Una petición con la misma `request_id` no crea anuncios duplicados. Si una llamada queda incierta, la operación se bloquea y se debe verificar en Ads Manager antes de reintentar. El mensaje entrante llega por el webhook existente de WhatsApp Cloud API al agente, conversación, contacto y CRM de la empresa, sin usar Accounts API ni Business Messaging API. Las llamadas de creación y activación aún no se han probado con una cuenta real; TikTok puede rechazar IDs, presupuesto, funciones o permisos efectivos.

La atribución individual exige un identificador fiable transmitido hasta el webhook de WhatsApp. TikTok no documenta en esta guía que el clic hacia WhatsApp entregue un ID de campaña en ese webhook. Sabero conserva el payload original del mensaje, pero no marca al contacto como proveniente de TikTok solo porque llegó al número anunciado. Los conjuntos CTM permiten medir conversiones en TikTok cuando están asociados a ese número; para enviar eventos CRM por Events API 2.0 se necesita configurar el conjunto de eventos, consentimiento y deduplicación, y validar el identificador compartido. [Events API 2.0](https://business-api.tiktok.com/portal/docs/events-api-for-web/v1.3).

| Función | Estado |
| --- | --- |
| Marketing API: cuentas y campañas en consulta | Implementado; pendiente validar permisos efectivos con una cuenta autorizada |
| Ad Comments: consulta | Implementado; pendiente validar permiso efectivo y respuesta real |
| Creación y publicación de campaña WhatsApp | Implementado con borrador desactivado y activación explícita; pendiente validación real con una cuenta habilitada |
| Respuestas automáticas a comentarios | Pendiente de validación de permisos, reglas de moderación y supervisión |
| Lead Generation y eventos de conversión | Pendiente de validación de endpoints, consentimiento y deduplicación |
| Accounts API: publicaciones y comentarios orgánicos | Pendiente de aprobación |
| Business Messaging API: mensajes privados | Pendiente de aprobación y disponibilidad regional |
| Campañas Click-to-WhatsApp | Número conectado, consulta CTM, creación y activación API implementadas; pendientes prueba real y confirmación de permisos efectivos por cuenta |

Los mensajes de WhatsApp de campañas TikTok deben seguir entrando por el flujo WhatsApp existente. No se atribuye una campaña a un contacto sin un identificador verificable.

## Matriz técnica de la prioridad WhatsApp

Los permisos de la aplicación que figuran aquí son los comunicados por el propietario desde el panel de TikTok; no equivalen a una prueba de cada endpoint con un token real. La habilitación regional de Perú fue confirmada por el propietario, pendiente de verificación con una cuenta publicitaria real.

| Función | Endpoint oficial | Permiso de aplicación | Disponible según panel | Implementación y prueba | Restricción o requisito adicional |
| --- | --- | --- | --- | --- | --- |
| Conectar anunciante | `/oauth2/access_token/` | Ad Account Management | All | Implementado; prueba automatizada | Autorizar una cuenta real |
| Consultar campañas | `/campaign/get/` | Ads Management | All | Implementado; prueba de aislamiento | Token de anunciante efectivo |
| Crear campaña desactivada | `/campaign/create/` | Ads Management | All | Implementado; prueba con respuesta simulada | Lead Generation manual; revisar migración Smart+ desde 2027 |
| Crear grupo hacia WhatsApp | `/adgroup/create/` | Ads Management | All | Implementado; payload probado sin gasto | Habilitación regional de Instant Messaging Ads; número conectado |
| Crear anuncio de video y CTA | `/ad/create/` | Ads Management | All | Implementado; payload probado sin gasto | Identidad, video y portada existentes y autorizados |
| Activar campaña | `/ad/status/update/`, `/adgroup/status/update/`, `/campaign/status/update/` | Ads Management | All | Implementado; requiere confirmación explícita; pruebas simuladas | Puede generar gasto; no probado en cuenta real |
| Consultar eventos CTM | `/ctm/message_event_set/get/` | CTM Event Management | All | Implementado; prueba automatizada | Conjunto de eventos asociado al número |
| Subir o listar videos por API | `/file/video/ad/upload/`, `/file/video/ad/search/` | Creative Management por verificar para cada endpoint | No seleccionado | No implementado | Usar IDs de material ya cargado en Ads Manager |
| Crear audiencias personalizadas | `/dmp/custom_audience/create/` | Audience Management | No seleccionado | No implementado | No bloquea ubicación y segmentación básica del grupo |
| Atribuir contacto individual | Webhook de WhatsApp Cloud API | WhatsApp de Meta | Conectado en Sabero | Se almacena payload original; no se infiere origen | Hace falta identificador fiable de campaña en el webhook |
| Reportar conversiones CRM | `/event/track/` Events API 2.0 | CRM Event Management / Measurement | All según panel | No implementado | Requiere conjunto de eventos, consentimiento, correspondencia y deduplicación validados |

Referencias: [anuncios de mensajería instantánea](https://business-api.tiktok.com/portal/docs/create-a-lead-generation-ad-with-optimization-location-as-instant-messaging-apps/v1.3), [conjuntos CTM](https://business-api.tiktok.com/portal/docs/get-the-message-event-sets-for-ad-creation/v1.3), [audiencias](https://business-api.tiktok.com/portal/docs/audience-integration/v1.3), [Events API 2.0](https://business-api.tiktok.com/portal/docs/events-api-for-web/v1.3).

## Verificación y despliegue

1. Configura las cinco variables en el entorno del backend, dejando el App Secret solo en el servidor.
   El despliegue habitual conserva el archivo `backend/.env.production` que ya existe en el servidor; no copia automáticamente el archivo local. Comprueba allí las cinco variables antes de iniciar el backend.
2. Confirma que la URL de redirección registrada en TikTok sea exactamente `https://agente.saberoconsulting.com/auth/tiktok/callback`.
3. Aplica migraciones con el procedimiento de despliegue habitual antes de iniciar el backend actualizado.
4. Con una cuenta de prueba, autoriza la aplicación, selecciona sus cuentas y comprueba campañas y comentarios.
5. Verifica que otra empresa no pueda consultar el ID de esa cuenta y que la revocación impida nuevos accesos.

## Guion de demostración (aproximadamente cuatro minutos)

0:00–0:40 Inicio de sesión y selección de empresa. 0:40–1:30 Conexión real de una cuenta de prueba, si las credenciales están disponibles, y selección de anunciantes. 1:30–2:20 Consulta real de campañas y comentarios publicitarios. 2:20–3:10 Mostrar con datos ficticios el flujo previsto de comentarios orgánicos y mensajes privados, con el rótulo **Demostración; pendiente de aprobación de TikTok**. 3:10–3:40 Mostrar el flujo WhatsApp y CRM existentes como función real, sin afirmar atribución automática de TikTok. 3:40–4:00 Desconexión de la cuenta de prueba.
