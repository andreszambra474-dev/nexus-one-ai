# Servidor de IA: chat, imágenes y bienvenida única

El navegador **nunca** contiene claves privadas. Todas las operaciones de IA pasan por dos Netlify Functions que también están disponibles en el servidor de desarrollo local:

- `POST /api/chat` → `netlify/functions/chat.mjs` (chat y las 24 herramientas)
- `POST /api/generate-image` → `netlify/functions/generate-image.mjs`
- `GET /api/health` → `netlify/functions/health.mjs` (diagnóstico sin secretos)

`netlify.toml` crea esas rutas. `scripts/dev-server.mjs` las sirve con el mismo código, activando solo en local el flag `NEXAONE_LOCAL_API=1`.

## Variables de servidor

Copia `.env.example` a la configuración de Netlify (Site configuration → Environment variables). No subas un archivo `.env` con valores reales.

| Variable | Uso |
| --- | --- |
| `GEMINI_API_KEY` | Habilita respuestas generadas y generación/edición de imágenes. Sin ella, el chat responde en modo local. |
| `GEMINI_TEXT_MODEL` | Opcional. Por defecto `gemini-3.8-flash`. |
| `GEMINI_IMAGE_MODEL` | Opcional. Por defecto `gemini-nano-banana-2.1`. |
| `GEMINI_MAX_OUTPUT_TOKENS` | Opcional, por defecto 1400. |
| `FIREBASE_PROJECT_ID` | Debe coincidir con `project_id` de la cuenta de servicio. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | JSON de la cuenta de servicio, entregado como una sola variable secreta. |

Sin `FIREBASE_SERVICE_ACCOUNT_JSON`, el endpoint de imágenes devuelve `IMAGE_SERVICE_NOT_CONFIGURED` y la app muestra una vista previa local claramente etiquetada. El chat sigue funcionando.

## Health check

`GET /api/health` devuelve:

- `geminiKey.present` y `geminiKey.plausible` (sin mostrar la clave).
- `firebaseAdmin.present`, `projectMatch` y `hasPrivateKey`.
- Modelos de texto e imagen configurados.
- Una lista `checks` con `level`, `code` y un mensaje accionable.

En la app: Perfil → Motor de IA → **Diagnosticar servidor**. Si aparece `GEMINI_API_KEY_FORMAT`, casi seguro pegaste la API key en el campo de App Check o usaste un nombre de variable distinto. Si aparece `FIREBASE_PROJECT_MISMATCH`, revisa `FIREBASE_PROJECT_ID` contra el `project_id` de la cuenta de servicio.

## Generación de las 24 herramientas

Cada herramienta envía `{ messages, tool: { id, fields, currency } }` a `/api/chat`. El servidor valida el ID contra el catálogo, construye un prompt experto específico con los campos aportados y usa `GEMINI_API_KEY`. Si no hay clave o Gemini falla, devuelve la plantilla local con `mode: "local"` y el motivo. Ninguna herramienta depende ya de App Check.

## Comportamiento del chat

- System prompt positiona al modelo como experto de NexaOne AI y prohíbe inventar datos.
- Acepta hasta 24 mensajes y 24 000 caracteres de contexto; cada mensaje se limita a 6000.
- Límite en memoria: 200 solicitudes/hora para sesiones verificadas y 60 para invitados. Solo se aplica cuando hay `GEMINI_API_KEY`; las respuestas locales no consumen cuota.
- Si Gemini falla o no hay cuota, devuelve una respuesta local útil con aviso `degraded: true`. Por eso el asistente está siempre disponible.
- El historial se guarda en este navegador; las imágenes no se guardan en localStorage por su tamaño.

## Imágenes

`purpose` controla la operación:

| Valor | Requisito | Costo |
| --- | --- | --- |
| `welcome` | Token de Firebase con `email_verified` y proveedor `google.com`. | Una sola vez por UID, marcada en `users/{uid}.welcomeImage`. |
| `image` | Token verificado con correo confirmado. | 1 crédito de imagen. |
| `edit` | Igual que `image`, más una imagen PNG/JPEG/WebP menor a 6 MB. | 1 crédito de imagen. |

La reserva y el marcador de bienvenida se hacen en una transacción de Firestore, antes de llamar a Gemini. Si el proveedor falla, la transacción devuelve el crédito o libera el marcador y marca el trabajo como `refunded`.

Colecciones del servidor:

- `users/{uid}`: `plan`, `freeImageUsed`, `imageCredits`, `welcomeImage`, `updatedAt`.
- `generationJobs/{jobId}`: `uid`, `kind`, `status`, `usedFreeWelcome`, timestamps.

Las reglas de seguridad de Firestore deben impedir que el cliente escriba en esas colecciones. Los créditos y el plan solo los cambia el servidor.

## Límites que siguen siendo responsabilidad del despliegue

- Las reglas de Firestore y la verificación de pagos no se implementan en el frontend.
- El límite por IP es en memoria y se reinicia con cada instancia; usa App Check/WAF para producción.
- Los datos devueltos en base64 pueden ser grandes; para tráfico alto conviene almacenar la imagen en Storage y devolver una URL firmada.
- Una cuenta verificada no demuestra que haya una sola persona: se necesitan señales adicionales contra abuso.
- Confirma el precio y la disponibilidad reales del modelo de imagen en tu proyecto de Google antes de publicar planes de pago.
