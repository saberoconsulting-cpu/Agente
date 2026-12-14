# Auditoría previa al despliegue: TikTok → WhatsApp

Fecha: 2026-12-13. Estado de liberación: **flujo de borrador disponible para una prueba real tras el despliegue**. La activación y el gasto requieren una confirmación separada del propietario. No se ejecutaron llamadas reales que creen o activen publicidad.

| # | Control | Resultado y acción |
| --- | --- | --- |
| 1 | Mensaje inicial | La guía oficial de Instant Messaging Ads no documenta un texto prellenado para WhatsApp en `/adgroup/create/` o `/ad/create/`. El `ad_text` es texto del anuncio, no mensaje del cliente. El mapeo general menciona `auto_message_id`, pero no demuestra que aplique al destino WhatsApp. No se envía un parámetro inventado. La intención se obtiene del mensaje que el cliente envíe al agente. |
| 2 | Origen y atribución | El webhook de WhatsApp conserva el payload original. La guía no garantiza un ID de campaña de TikTok en ese webhook. No se asigna origen TikTok por número de teléfono, texto libre ni coincidencia temporal. Atribución individual pendiente de un identificador verificable extremo a extremo. |
| 3 | Gestión de campañas | `/campaign/get/` permite consultar campañas. Creación y activación están implementadas detrás de la compuerta. Faltan en Sabero pausa, reactivación de campañas activas, cambio de presupuesto y métricas por `/report/integrated/get/`; usar Ads Manager para estas tareas hasta implementarlas y probarlas. |
| 4 | Eventos de conversión | `CTM Event Management` permite consultar conjuntos con `/ctm/message_event_set/get/`. La documentación de CTM no ofrece en ese grupo un endpoint para reportar mensajes. TikTok recomienda Events API 2.0 `/event/track/` para CRM, pero exige fuente de eventos, consentimiento, identificadores y deduplicación. No enviar eventos de WhatsApp como conversiones TikTok sin configuración y prueba real. |
| 5 | Duplicados | Tabla `tiktok_whatsapp_ads` con `unique(company_id,request_id)`, bloqueo por empresa/solicitud y hash de payload. Un intento incierto se bloquea; el operador debe reconciliarlo en Ads Manager antes de una nueva solicitud. No hay garantía de idempotencia del proveedor si una solicitud queda ambigua tras un timeout. |
| 6 | Presupuesto y cuenta | La validación local exige importe positivo; TikTok documenta mínimo de campaña superior a USD 50 y mínimo de grupo según días, pero no se consulta aún moneda ni zona horaria de cada anunciante. TikTok validará el presupuesto y puede rechazarlo. Verificar moneda y zona horaria en Ads Manager antes de la prueba. |
| 7 | Token y errores | El token se cifra en reposo. HTTP 401/403 solicita reconectar; cualquier fallo de TikTok detiene la acción. TikTok también puede devolver códigos propios con HTTP 200: falta clasificar todos esos códigos mediante una prueba real de cuenta. Ninguna activación continúa tras un error del proveedor. |
| 8 | Multiempresa | Cuenta seleccionada y número conectado se comprueban con `company_id` antes de crear y activar. Pruebas automatizadas cubren rechazo de cuenta no seleccionada y número ajeno. Falta prueba integrada con dos bases de datos de empresas. |
| 9 | Revisión del anuncio | El código aún no consulta `/ad/get/` para confirmar `secondary_status` y aprobación de TikTok. Revisar el estado real en Ads Manager antes de pulsar **Publicar y activar gasto**. TikTok puede mantener un anuncio pendiente sin entregarlo. |
| 10 | Migración y respaldo | `0011_tiktok_whatsapp_ads` es aditiva y Prisma valida el esquema. El despliegue habitual aplica `prisma migrate deploy` y migraciones de empresas, pero no toma respaldo de base de datos antes de ello. Se requiere respaldo verificado de la base compartida y de las bases de empresas, y comprobación de restauración, antes de ejecutar el script de producción. |

## Condiciones para abrir la escritura

1. Confirmar en una cuenta real moneda, zona horaria, presupuesto mínimo, objetivo y soporte de anuncios WhatsApp.
2. Verificar identidades, video y portada ya autorizados sin Creative Management.
3. Consultar estado de revisión del anuncio antes de permitir activación y probar las rutas de error de token.
4. Probar una creación desactivada con una cuenta autorizada y comprobar en Ads Manager que no entrega impresiones.
5. Tomar y verificar respaldos de todas las bases que migrará el despliegue.
6. La publicación sigue requiriendo la confirmación explícita del propietario en la interfaz; no activarla durante una prueba sin presupuesto aprobado.

Fuentes: [Instant Messaging Ads](https://business-api.tiktok.com/portal/docs/create-a-lead-generation-ad-with-optimization-location-as-instant-messaging-apps/v1.3), [mapeo Ads Manager/API](https://business-api.tiktok.com/portal/docs/mapping-between-campaign-features-in-tiktok-ads-manager-and-api-configurations/v1.3), [CTM Events](https://business-api.tiktok.com/portal/docs/ctm-events/v1.3), [Events API 2.0](https://business-api.tiktok.com/portal/docs/events-api-for-web/v1.3), [presupuestos](https://business-api.tiktok.com/gateway/docs/index?doc_id=1701890928827393), [reportes](https://business-api.tiktok.com/portal/docs/reporting-faqs/v1.3).
