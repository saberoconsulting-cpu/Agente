# Audios de WhatsApp en SABERO AI

## Diseño y alcance

La entrada firmada de Meta sigue pasando por WhatsappService y la cola compartida de PostgreSQL. El worker reserva dos líneas para audio, con un mensaje en cada una. Las líneas de texto, imágenes y estados siguen independientes. Para cada número empresarial y contacto, un audio espera los mensajes anteriores y los posteriores esperan ese audio según el orden de ingreso a la cola. No se fusionan audios. Meta puede entregar eventos fuera de orden.

El worker resuelve la empresa, el contacto, la conversación y las credenciales de la línea. VoiceService consulta el plan y el periodo existentes, comprueba la cuota antes de descargar, decodifica con FFmpeg y mide los bytes PCM. La función reserve_voice en la base compartida serializa las reservas de cada empresa con un bloqueo transaccional. La clave empresa y mensaje evita cobrar dos veces. Se suman trabajos completados y reservas activas. Las reservas abandonadas se liberan al reservar de nuevo después de tres minutos. Un silencio o fallo no gasta cuota. La cola conserva los reintentos habituales del webhook, con seis intentos máximos. El cliente HTTP reintenta una vez un 429 antes de solicitar texto.

La transcripción sustituye el cuerpo del mensaje original mediante MessageStore.amend en el almacén del cliente, PostgreSQL o MongoDB. El agente recibe ese texto con la conversación original, historial, reglas y catálogo. Las respuestas al audio son de texto. Si el asesor tomó el control se conserva la transcripción y se omite la respuesta. Se verifica la versión de la atención antes de enviar. Los mensajes con marca temporal anterior a la reactivación se registran sin contestar.

En Contactos, el propietario o administrador asignado toma la conversación dentro de la ventana de atención. El navegador pide permiso, graba con MediaRecorder, muestra tiempo y permite cancelar, reproducir, eliminar o enviar. El botón Enviar audio adjunta solo la grabación. El backend convierte a Ogg/Opus mono, sube a Meta y valida nuevamente la asignación, ventana, baja del destinatario, empresa, contacto, identificador de envío y permiso del plan. El trabajo de transcripción saliente se encola tras el envío y nunca genera una respuesta automática. Ambos sentidos comparten cuota. El envío manual sigue disponible sin cuota si el plan lo permite y el conversor está operativo.

No se generan voces. FFmpeg recibe y entrega bytes por tuberías. Los buffers se liberan al terminar la solicitud. El navegador revoca el objeto de previsualización y detiene el micrófono. No se guardan archivos de voz en tablas, buckets ni volúmenes. Los mensajes conservan los identificadores del medio, remitente, dirección, fecha, texto y recibos habituales. La tabla compartida voice_jobs solo guarda la empresa, el identificador de mensaje, periodo, plan, dirección, duración en milisegundos, estado y tiempos. El CRM permite intentar la descarga histórica desde WhatsApp. Muestra un aviso si falla y conserva el texto. La disponibilidad de Meta no es permanente. Las transcripciones entran al flujo comercial de IA ya configurado por la empresa.

## Configuración

| Variable | Dónde | Uso |
| --- | --- | --- |
| VOICE_TOKEN | Entorno seguro de Compose | Secreto aleatorio de al menos 32 caracteres, compartido exclusivamente por backend, worker y voice. Generar con openssl rand -hex 32. |
| WHISPER_MODEL | Compose, al construir | small por defecto. También tiny y base. Requiere reconstruir la imagen al cambiar. |
| VOICE_URL | Backend y worker | El archivo complementario inyecta http://voice:8080. En pruebas locales se usa loopback. |
| VOICE_USD_HOUR | backend/.env.production | Costo propio por hora en USD, opcional. Sin valor aparece «Sin tarifa». |
| WHISPER_PATH | Contenedor voice | /model, directorio local con pesos, configuración, vocabulario y tokenizador. |
| FFMPEG | Solo si se necesita otra ruta | Ejecutable FFmpeg del sistema, por defecto ffmpeg. |

Conservar PLATFORM_API_URL, PLATFORM_ADMIN_TOKEN y la configuración actual de Meta y del worker. Usar WEBHOOK_SIGNATURE_REQUIRED=true y META_APP_SECRET. El microservicio recibe únicamente el token interno y bytes. No configurar credenciales de Meta allí. La biblioteca de planes llega por la API central existente. Sin plan reconocido, catálogo o configuración interna válida, la funcionalidad queda desactivada. El catálogo se refresca cada minuto.

El catálogo inicial copia una sola vez el número de imágenes existente como cuota independiente de audios. Con los planes base son 50 en prueba, 50 en Básico, 80 en Estándar, 120 en Pro, 200 en Empresarial y 500 en el plan interno. Cambiar una cuota de imágenes después no altera los audios. Los minutos en cero no añaden tope comercial. La duración en cero aplica el máximo técnico de 300 segundos. Cero audios impide transcribir. La prueba tiene una bolsa única y los planes mensuales se reinician el primer día UTC, como las imágenes. No hay cobro por excedentes. Los precios y el historial de pagos no se modifican.

## Despliegue gradual

1. Respaldar las bases y preparar un entorno de pruebas con los archivos de producción del frontend y backend, certificados y red externa que usa el proyecto. Usar las credenciales de migración de cada base. En platform ejecutar `npm run admin -- init` con la conexión de control. Esto aplica el esquema aditivo de platform/src/plans.mjs. Actualizar la API de plataforma antes que el agente. Confirmar las columnas audio_enabled, audio_count, audio_minutes, audio_seconds y audio_manual en platform_plans.
2. En backend ejecutar `npm run db:migrate:shared` con la conexión compartida del agente y su esquema habitual. Requiere las migraciones básicas del proyecto. El archivo 004_voice.sql incluye la función, la tabla de métricas y los índices. No ejecutar en cada tenant. Confirmar que los roles del agente pueden consultar y actualizar voice_jobs y ejecutar reserve_voice.
3. Inyectar VOICE_TOKEN desde el gestor de secretos del despliegue. En la raíz validar y construir con los comandos de abajo. La construcción instala Python, FFmpeg y Faster-Whisper y descarga el modelo público una vez. El proceso trabaja en CPU INT8 con dos hilos, sistema de archivos de solo lectura, red privada interna, sin puertos publicados y con límites de 2 CPU y 2500 MB. No añadir un proxy público para voice.
4. Arrancar primero voice y después los procesos del agente. Actualizar todos los workers juntos. Validar la configuración de Nginx y recargarla. La ruta de medios admite 17 MB de multipart, con 16 MiB de archivo en NestJS. El resto conserva el límite previo. El micrófono necesita HTTPS o localhost.
5. En Planes revisar las cuotas antes de habilitarlas comercialmente. Verificar con una empresa de prueba, una línea autorizada y un contacto de prueba el envío, los recibos de Meta, la toma de control, la devolución a IA y el rechazo por cuota. Confirmar que desde fuera de Docker no hay acceso a voice. Para revertir desactivar ambos permisos de audio en los planes y volver a las imágenes anteriores de la aplicación, sin borrar tablas ni mensajes.

```sh
dc() { docker compose -f docker-compose.production.yml -f docker-compose.voice.yml "$@"; }
dc config --quiet
dc build voice backend worker frontend
dc up -d voice
dc up -d backend worker frontend nginx
dc exec nginx nginx -t && dc exec nginx nginx -s reload
```

## Endpoints y métricas

Todas las rutas de voice exigen Authorization Bearer con VOICE_TOKEN. El servicio acepta cuerpos binarios con longitud conocida hasta 16 MiB. Admite Ogg, WebM, MP4, WAV, MP3 y AAC según cabecera y decodificación válida. Usa FFmpeg con protocolo pipe y máximo 12 s por conversión. Hay hasta cuatro solicitudes en curso y una inferencia por instancia, 15 s de espera para adquirir turno y 70 s de inferencia antes de cerrar el proceso de reconocimiento. Un audio largo puede alcanzar ese tiempo antes del máximo de cinco minutos.

| Ruta privada | Entrada y resultado |
| --- | --- |
| POST /decode | Audio a PCM mono s16le de 16 kHz. 32 bytes por milisegundo. |
| POST /encode | Audio del navegador a Ogg/Opus. |
| POST /transcribe | PCM a JSON con text en español. |
| GET /metrics | Solicitudes activas, espera, RAM RSS, segundos de CPU de procesos vivos, errores y tiempo activo. |

En la API del agente se reutilizan POST /api/v1/leads/:id/media y POST /api/v1/leads/:id/messages. GET /api/v1/plan-usage expone el consumo de la empresa autenticada. Mi plan muestra el estado y la renovación. El panel de propietarios y administradores avisa al 80, 90 y 100 por ciento, con actualización cada minuto. No se envían correos. GET /api/v1/plan-usage/voice-metrics está restringido al administrador de plataforma. En Planes se muestran los totales del mes UTC por empresa y plan, la cola y el estado del proceso. Actualizar toma otra muestra. La estimación multiplica los milisegundos transcurridos de trabajos completados y fallidos por la tarifa horaria dividida entre 3 600 000. Incluye espera y puede solaparse en concurrencia. No mide el costo total de una máquina ociosa ni la factura real.

## Pruebas reproducibles

- El script backend/scripts/voice-integration.cjs se ejecuta en backend con `node -r ts-node/register/transpile-only scripts/voice-integration.cjs`. Usar un PostgreSQL de pruebas dedicado con PGHOST=127.0.0.1, PGUSER=voice_test, PGPORT, PGPASSWORD y PGDATABASE. Crea y elimina su propio esquema. Para integrar reconocimiento establecer VOICE_URL en localhost numérico, VOICE_TOKEN, TEST_WAV y opcionalmente TEST_WEBM. El ensayo espera la frase «sistema solar» de la muestra indicada en el informe.
- Para Jest configurar WHATSAPP_QUEUE_TEST_URL exclusivamente con una base desechable. Las pruebas existentes de cola recrean tablas. Ejecutar `node node_modules/jest/bin/jest --runInBand` en backend.
- En frontend, con esbuild y el Playwright local de platform/generated/browser, ejecutar `node test/voice-recorder.mjs` con TEST_BROWSER apuntando a Edge o Chromium. TEST_WEBM permite guardar únicamente la muestra de prueba del micrófono virtual.
- Para comparar modelos, instalar voice/requirements.txt y httpx en un entorno Python 3.11 aislado. En un directorio de pruebas preparar spanish.wav, reference.txt y subdirectorios tiny, base y small mediante faster_whisper.utils.download_model con output_dir para cada uno. Definir VOICE_TOKEN y ejecutar `python voice/benchmark.py RUTA tiny base small`. Para la prueba HTTP directa lanzar en voice `uvicorn app:app --host 127.0.0.1 --port 57488` con WHISPER_PATH apuntando al modelo elegido.

Ver el [informe de validación](audio-pruebas.md).
