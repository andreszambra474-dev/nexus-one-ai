# Cambios

## 0.12.0 — 2026-12-11 · Migración a Cloudflare Workers

- Añadido `src/index.js` como backend Worker para chat, generación/edición de imágenes y diagnóstico.
- Añadido `src/firebase-rest.js`: verificación de ID tokens Firebase, comprobación de cuentas deshabilitadas/revocadas y operaciones Firestore REST.
- Movida la lógica compartida de IA a `src/ai-core.mjs`.
- Añadida configuración `wrangler.jsonc`, comandos Wrangler y pruebas del Worker.
- Retirados `netlify.toml`, las funciones y la biblioteca de backend heredadas, y el servidor local que dependía de ellas.
- Actualizada la documentación para configurar secretos y variables en Cloudflare.
- El despliegue real permanece pendiente de CI final, configuración de secretos y pruebas con Firebase/Gemini reales.

## 0.11.1 — 2026-11-24

- Las 24 herramientas generan con Gemini desde el backend; cada herramienta tiene una regla experta y una respuesta local de respaldo.
- Añadido el asistente NexaOne AI 24/7 con historial local, sugerencias, copia y envío al editor.
- Añadido el estudio de imágenes con generación, edición y bienvenida única para cuentas verificadas con Google.
- Añadido control de créditos y trabajos de generación en Firestore.
- Añadido diagnóstico de configuración sin mostrar secretos.
- Añadidos cuatro temas visuales seleccionables.

## 0.11.0 — 2026-11-24

- Recuperada y modularizada la base del prototipo.
- Separados interfaz, estilos, catálogo, generadores, almacenamiento y autenticación.
- Añadidas pruebas automáticas, herramientas locales y cálculos de presupuesto/precio.
