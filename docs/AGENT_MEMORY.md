# Memoria de proyecto · Nexa One AI

Actualizado: 2026-12-11. Repositorio de trabajo: `andreszambra474-dev/nexus-one-ai`. Rama: `work/nexaone-v0.11.1-themes`. PR: https://github.com/andreszambra474-dev/nexus-one-ai/pull/1.

## Objetivo

Mantener la aplicación Nexa One AI con sus 24 herramientas, chat Gemini, generación/edición de imágenes, Firebase Authentication y control de créditos Firestore. El usuario decidió migrar completamente el backend y el hosting a Cloudflare Workers; no se debe volver a proponer Netlify como destino.

## Cambios de esta rama

- Cuatro temas visuales seleccionables.
- Worker en `src/index.js` con rutas `/api/chat`, `/api/generate-image` y `/api/health`.
- Lógica compartida de IA en `src/ai-core.mjs`.
- Verificación de ID tokens Firebase y operaciones de créditos/trabajos Firestore REST en `src/firebase-rest.js`.
- Configuración Cloudflare en `wrangler.jsonc`; assets estáticos desde `public/`.
- Scripts npm para Wrangler, comprobaciones y pruebas.
- Retirados los archivos de backend y configuración del hosting anterior.

## Configuración pendiente del propietario

Cloudflare debe recibir como secretos `GEMINI_API_KEY` y `FIREBASE_SERVICE_ACCOUNT_JSON`. Debe recibir como variables `FIREBASE_PROJECT_ID=nexaone-ai`, `FIREBASE_WEB_API_KEY`, y opcionalmente los modelos Gemini y máximo de tokens. Nunca copiar los secretos al repositorio.

## Límites y pendientes

- No se ha hecho un despliegue real.
- Ejecutar CI sobre el commit más reciente y resolver errores.
- Probar con credenciales reales Firebase/Gemini: chat, imágenes, edición, bienvenida, saldo insuficiente y reembolso.
- Rate limit del chat aún vive en memoria por isolate; usar rate limiting de Cloudflare o Durable Objects antes de tráfico significativo.
- PayPal, sincronización de proyectos entre dispositivos y traducción completa siguen pendientes.
- No fusionar PR ni tocar `main` sin autorización explícita.
