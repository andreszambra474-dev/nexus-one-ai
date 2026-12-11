# Memoria de la sesión · NexaOne AI v0.11.1

Fecha: 2026-11-24 · Rama: `arena/848c6639-nexaone-ai` · PR: https://github.com/andreszambra474-dev/Nexaone-ai/pull/4 · Commit principal: `4e2ba11`

Este archivo es el registro persistente del trabajo realizado. No contiene credenciales, claves ni datos personales sensibles.

## Objetivo del usuario

Dejar NexaOne AI lista como aplicación de IA similar a ChatGPT/Gemini/Claude/Grok, sin eliminar herramientas, con chat 24/7, generación real de imágenes con Gemini, una imagen de bienvenida por cuenta verificada con Google, y todas las 24 herramientas funcionando con IA en lugar de plantillas estáticas.

## Lo implementado

1. **24 herramientas con IA real.** Cada herramienta envía su ID y campos a `POST /api/chat`. El servidor valida el ID contra `catalog.js`, construye un prompt experto específico en `netlify/lib/ai-core.mjs` y llama a Gemini con `GEMINI_API_KEY`. Antes dependían de App Check en el navegador.
2. **Asistente NexaOne AI 24/7.** Chat flotante (`public/js/chat.js`) con sugerencias, historial local, copia, envío al editor y adjunción de imágenes para edición.
3. **Respuesta local verificable.** Si no hay clave o Gemini falla, se entrega la plantilla local con `mode: "local"` y se informa el código HTTP/causa. Nunca se presenta como IA generativa.
4. **Estudio de imágenes.** Generación, edición con imagen adjunta e imagen de bienvenida única por cuenta verificada con Google, controlada con transacciones en Firestore (`users/{uid}.welcomeImage`).
5. **Backend.** `netlify/functions/chat.mjs`, `generate-image.mjs`, `health.mjs` y `netlify/lib/ai-core.mjs`. Rutas `/api/chat`, `/api/generate-image`, `/api/health` en `netlify.toml` y en el servidor de desarrollo local.
6. **Diagnóstico sin secretos.** `GET /api/health` y el botón «Diagnosticar servidor» informan si falta la clave, si su formato es inválido o si Firebase Admin no coincide, sin imprimir valores sensibles.
7. **Autenticación.** `auth.js` emite `nexaone:auth` con proveedor, verificación y token para sincronizar chat y bienvenida.
8. **App Check quedó opcional.** El laboratorio heredado se conservó, pero ya no es obligatorio para generar. Pegar una API key en ese campo muestra una advertencia explícita.

## Decisiones técnicas importantes

- La clave Gemini vive solo en el servidor (`GEMINI_API_KEY` en Netlify); nunca en `public/` ni en el chat.
- El texto usa por defecto `gemini-3.8-flash`; la imagen usa `gemini-nano-banana-2.1`, ambos configurables por variable de entorno.
- El límite por IP solo se aplica cuando hay API key real: 60/h invitados y 200/h sesiones verificadas. En modo local no hay límite porque no consume cuota.
- La imagen de bienvenida exige `email_verified` y proveedor `google.com`. Si Gemini falla, la transacción devuelve el crédito o libera la marca de bienvenida.
- No se activaron pagos ni suscripciones.

## Verificación

- `npm run check`: correcto.
- `npm test`: 22/22 pruebas correctas.
- Prueba HTTP de las 24 herramientas: 24/24 devolvieron contenido.
- Se detectó y corrigió un bug real: el límite anterior de 20/h bloqueaba las últimas herramientas durante la prueba secuencial.

## Para continuar

1. Configurar en Netlify: `GEMINI_API_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON` y opcionalmente `GEMINI_TEXT_MODEL` / `GEMINI_IMAGE_MODEL`.
2. Habilitar Google en Firebase Authentication y autorizar el dominio de despliegue.
3. Crear reglas de Firestore que prohíban escrituras del cliente en `users` y `generationJobs`.
4. Pulsar «Diagnosticar servidor» en Perfil → Motor de IA y compartir solo el código de error si persiste.
5. Pendiente fuera de este alcance: PayPal/cobros, sincronización por usuario, traducción completa ES/EN/PT y validación en Android.
