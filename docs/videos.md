# Biblioteca de videos de WhatsApp

## Alcance

La biblioteca es opcional, por empresa y separada del catálogo de productos. Admite hasta cuatro videos MP4 de 16 MiB cada uno. Cada elemento guarda título, descripción de hasta 300 caracteres y la condición para enviarlo. Si no hay videos configurados, el agente no recibe instrucciones ni una lista de videos.

Los videos subidos se guardan en R2 bajo el prefijo privado `<empresa>/agent-videos/`; la política `agent_videos` guarda solo la clave del objeto y sus metadatos. El prefijo y las claves del catálogo no se usan ni se modifican. Las URL HTTPS de MP4 configuradas previamente siguen siendo válidas.

El agente elige videos de acuerdo con su descripción y condición, y los envía por WhatsApp cuando corresponda. En Contactos, un propietario o administrador que tiene tomada la conversación puede elegir un video guardado para enviarlo manualmente; se conservan las comprobaciones existentes de empresa, ventana de 24 horas, bajas e idempotencia. El envío manual de archivos adjuntos sigue disponible en paralelo.

## Configuración

La subida necesita la configuración R2 que ya usa el almacenamiento privado:

| Variable | Uso |
| --- | --- |
| `R2_BUCKET_NAME` | Nombre del bucket privado |
| `R2_ACCOUNT_ID` o `R2_ENDPOINT` | Endpoint de Cloudflare R2 |
| `R2_ACCESS_KEY_ID` | Credencial de acceso del servidor |
| `R2_SECRET_ACCESS_KEY` | Secreto de acceso del servidor |
| `R2_REGION` | Región del cliente S3; opcional, por defecto `auto` |

No añadir estas credenciales al frontend. La implementación no requiere una migración nueva: usa `negotiation_policies` existente. El almacenamiento privado no debe exponerse mediante un bucket público.

## Validación

- `npm run build` en `backend` y `frontend`.
- En `backend`, ejecutar los tests de `agent-videos.service.spec.ts`, `sales-agent/videos.spec.ts`, `contact-workspace.service.spec.ts` y `whatsapp.service.spec.ts`.
- En un entorno de prueba con R2 y un número de WhatsApp autorizado, verificar subida, límite de cuatro, edición y eliminación, selección manual y envío del agente. Confirmar que otra empresa no puede leer ni enviar el objeto.
