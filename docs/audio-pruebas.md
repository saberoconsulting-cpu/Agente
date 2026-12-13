# Informe de validación de audio

12 de diciembre de 2026 · Ejecución local en Windows, CPU, Python 3.11, Faster-Whisper 1.2.1, FFmpeg 7.1, PostgreSQL 17 y Edge sin interfaz gráfica.

## Comparación de modelos

Se utilizó la grabación pública [FLEURS, español latinoamericano](https://huggingface.co/datasets/google/fleurs/tree/main/data/es_419), partición dev, archivo 10027710469591428283.wav. Duración de 8,4 segundos, referencia de 16 palabras. Se convirtió primero a Ogg/Opus y luego a PCM. Se usaron dos hilos de CPU, INT8, español fijo, VAD y beam size 1. La prueba de ruido añade ruido gaussiano reproducible con una relación señal/ruido de 10 dB. WER mide ediciones por palabra, normalizando mayúsculas y puntuación. Los tiempos son de una ejecución por condición, sin descarga de modelos ni llamadas a WhatsApp.

| Modelo | Arranque e inferencia | Segunda inferencia | Con ruido | RAM RSS en caliente | CPU en segunda inferencia | WER limpia | WER con ruido |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| tiny | 2,141 s | 0,484 s | 0,484 s | 259 MB | 0,97 s | 18,8 % | 37,5 % |
| base | 2,547 s | 0,890 s | 0,922 s | 305 MB | 1,81 s | 25 % | 25 % |
| small | 4,891 s | 2,578 s | 2,734 s | 491 MB | 5,12 s | 0 % | 0 % |

Se eligió small provisionalmente por precisión. Una repetición posterior tardó 2,765 s en caliente y 2,781 s con ruido, con 490 MB RSS. El silencio de dos segundos devolvió texto vacío en los tres modelos. La muestra es insuficiente para predecir resultados con nombres de proyectos, precios, direcciones, acentos regionales o ruido ambiental real. El RSS es una lectura de los procesos vivos, no el máximo de memoria del host. Las mediciones de CPU suman tiempo de usuario y sistema de procesos vivos y pueden superar el tiempo de reloj por ejecución paralela.

## Pruebas completadas

| Verificación | Resultado |
| --- | --- |
| Backend | 419 pruebas aprobadas en 48 suites, incluidas las de cola y estado de cuenta con PostgreSQL temporal. TypeScript del frontend y backend sin errores. |
| Plataforma | 16 pruebas aprobadas sobre catálogo, precios de Izipay, edición y presentación de mensajes y recibos. Sin transacciones comerciales reales. |
| Entrada de WhatsApp | Webhook firmado de prueba con estructura de Meta, extracción, control de duplicados, texto de respuesta y conservación del identificador de conversación. Se sustituyeron en prueba el transporte Meta y el proveedor comercial. |
| Control humano | Transcripción sin respuesta durante pausa, descarte de respuestas obsoletas, reanudación con mensaje nuevo, permisos y ventana de atención. |
| Navegador | Edge con dispositivo virtual, ancho de 375 px. Permiso, temporizador, cancelación, reproducción, descarte y entrega al manejador de envío. El WebM de 3452 bytes se convirtió por HTTP a Ogg/Opus. |
| Servicio y persistencia | Uvicorn local con autenticación, reconocimiento real de dos solicitudes concurrentes de entrada y salida. Se actualizó solo el texto de la empresa correcta. Se rechazó el acceso a métricas desde un perfil sin permiso. |
| Concurrencia y duplicados | 32 reservas simultáneas con un máximo de cuatro, exactamente cuatro aceptadas. Se verificaron límite de minutos, mensaje repetido, otra empresa con el mismo identificador, dos consumidores y orden por contacto. |
| Cuotas | Se comprobó el bloqueo previo a descargar al llegar al 100 %, permiso manual independiente, desactivación del permiso manual, duración excesiva, tramo de 80 y 90 %, renovación mensual UTC y prueba sin reinicio mensual. |
| Errores | Se verificaron solicitud interna sin token, formato inválido, Ogg corrupto, modelo no disponible, silencio y fallback a texto. Los fallos de formato no gastaron cuota. El servicio usa tuberías y el directorio temporal de prueba permaneció vacío después de un éxito y un fallo de conversión. |
| Infraestructura | Validación estática de Compose con frontend/.env.example en lugar del archivo de producción ausente. Se comprobó que voice solo se conecta a voice_private interna y no publica puertos. |

En la pasada HTTP con dos transcripciones se observaron 462,6 MB RSS y 15,17 segundos acumulados de CPU en 11 segundos de actividad del proceso, sin errores. Una prueba posterior incluyó además el rechazo deliberado de un archivo inválido. El costo monetario no se calculó por falta de una tarifa de infraestructura medida. El panel presenta la tarifa como ausente hasta configurar VOICE_USD_HOUR.

## Pendientes antes de activar para clientes

- Ejecutar la imagen en Docker Linux y comprobar instalación del modelo, memoria máxima, saturación, reinicio y alcance de la red. Docker Desktop no tenía el motor iniciado y faltaba frontend/.env.production.
- Probar una línea de Meta y un destinatario autorizados. Falta verificar recepción y entrega reales, disponibilidad posterior, expiración del medio y cómo aparece la nota de voz en el teléfono. No se enviaron mensajes a clientes.
- Probar micrófonos físicos y navegadores móviles, grabaciones con ruido ambiental real, audios largos y un conjunto representativo de mensajes comerciales. Validar con varias empresas de prueba y un almacén MongoDB real si se utiliza ese modo.
- Revisar [la guía de despliegue](audio.md) y confirmar que los límites iniciales son adecuados para la capacidad medida en el servidor final.
