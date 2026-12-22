# Cloudflare Worker: Gemini (texto), FLUX (imágenes), Firebase y Firestore

El navegador no contiene claves privadas. Las rutas `/api/chat`, `/api/generate-image` y `/api/health` se ejecutan en `src/index.js`.

## Configuración en Cloudflare

En Workers & Pages → tu Worker → Settings → Variables and Secrets, configura:

| Nombre | Tipo | Obligatorio | Uso |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Secret | Sí | Clave de Gemini exclusivamente para chat de texto y llamadas Gemini Live cuando estén integradas. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Secret | Sí para imágenes | JSON completo de la cuenta de servicio Firebase, en una sola variable. |
| `FIREBASE_WEB_API_KEY` | Variable | Sí para imágenes | API key web pública de Firebase; permite consultar el estado de la cuenta y rechazar usuarios deshabilitados o tokens revocados. |
| `FIREBASE_PROJECT_ID` | Variable | Sí para imágenes | ID del proyecto Firebase; debe coincidir con `project_id` de la cuenta de servicio. |
| `GEMINI_TEXT_MODELS` | Variable | No | Cadena de modelos de texto separados por comas; por defecto 3.8 → Hydrogen → 3.5 → 3.6. |
| `GEMINI_TEXT_MODEL` | Variable | No | Compatibilidad: si se define, se intenta primero y luego la cadena de respaldo. |
| `GEMINI_IMAGE_MODEL` | Variable | No | No se utiliza: las imágenes se generan exclusivamente con FLUX. |
| `GEMINI_MAX_OUTPUT_TOKENS` | Variable | No | Máximo de salida del chat; por defecto 2200. |

No copies el contenido de la cuenta de servicio a GitHub ni a `.env.example`. Añade los secretos en el panel de Cloudflare o con `npx wrangler secret put GEMINI_API_KEY` y `npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON`. La clave web se puede leer desde la configuración pública existente de Firebase, pero debe limitarse en Google Cloud a las APIs necesarias.

## Autenticación y autorización

El Worker verifica la firma RS256 del ID token Firebase mediante las claves públicas de Secure Token, y valida proyecto, emisor, audiencia, expiración y tiempo de autenticación. Después consulta Identity Toolkit para rechazar cuentas deshabilitadas y tokens revocados. Si falta `FIREBASE_WEB_API_KEY`, la generación de imágenes se bloquea.

- Imagen normal y edición: requieren token válido y correo verificado.
- Imagen de bienvenida: además requiere proveedor Google y correo verificado.
- La clave privada de la cuenta de servicio se utiliza solo en el Worker para obtener un token OAuth de Google.

## Créditos y Firestore

Las operaciones usan Firestore REST. La reserva y creación del trabajo se ejecutan en un único commit con precondiciones `updateTime` / `exists:false`, para evitar descontar dos veces el mismo saldo ante solicitudes simultáneas. Si FLUX falla, el Worker intenta devolver el crédito y marca el trabajo como reembolsado. Los fallos de reembolso se registran para reconciliación.

Colecciones:

- `users/{uid}`: plan, saldo de imágenes y estado de bienvenida.
- `generationJobs/{jobId}`: UID, tipo, estado y fechas.

Las reglas de Firestore deben negar escrituras directas del cliente en ambas colecciones. No concedas acceso público a los documentos.

## Fallback de modelos de texto\n\nEl chat intenta los modelos en este orden predeterminado: `gemini-3.8-flash`, `gemini-4-hydrogen`, `gemini-3.5-flash` y `gemini-3.6-flash`. Si un modelo devuelve un error transitorio, no está disponible (404), agota su cuota (429), presenta un error temporal del servidor o falla por red/timeout, se prueba el siguiente. Errores de clave o permisos (400/401/403) no provocan reintentos inútiles: se activa el modo local. Una sola `GEMINI_API_KEY` se utiliza para todos los modelos; cada modelo debe estar disponible para esa clave y proyecto. Gemini 3.6 Flash está bloqueado para proyectos nuevos/inactivos y tiene retirada anunciada para el 28 de enero de 2027, por eso queda al final de la cadena.\n\n## Modelos de imágenes FLUX\n\n- FLUX.1 Schnell: `@cf/black-forest-labs/flux-1-schnell`, generación de imágenes.\n- FLUX.2 Klein 9B: `@cf/black-forest-labs/flux-2-klein-9b`, generación y edición con hasta cuatro imágenes de referencia.\n- Ambos se invocan mediante `env.AI.run(...)`; no se configura `OPENAI_API_KEY`, `GEMINI_IMAGE_MODEL` ni una clave de FLUX.\n- Workers AI incluye una asignación gratuita diaria de 10.000 Neurons. Al agotarla, las solicitudes pueden fallar hasta el reinicio del límite; el plan Workers Paid cobra el uso que supere esa asignación. Consulta el consumo en el panel de Cloudflare.\n\n## Diagnóstico

`GET /api/health` devuelve presencia/formato de la clave Gemini, disponibilidad del binding Workers AI, configuración del proyecto y estado de la cuenta de servicio, sin devolver secretos. La verificación final de Firestore y Gemini exige probar el Worker con credenciales reales.

## Límites y pruebas pendientes

- El rate limit del chat vive en memoria de cada isolate y no es una cuota global duradera. Para producción con tráfico, añade Cloudflare Rate Limiting o Durable Objects.
- La reserva de créditos usa commits condicionados, no una transacción Firestore interactiva; los conflictos se rechazan de forma segura y pueden requerir reintento.
- Las imágenes se devuelven en base64; para alto volumen conviene usar Cloudflare R2 o Firebase Storage con URLs de acceso controlado.
- No se han probado credenciales reales del propietario, cuotas Gemini, reglas Firestore ni reembolsos en producción.
- No desplegar hasta configurar variables, ejecutar CI y realizar pruebas de humo.
