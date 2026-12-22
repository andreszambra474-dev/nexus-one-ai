# Validación de la migración a Cloudflare

## Comprobaciones automatizadas

El flujo de GitHub Actions ejecuta:

- `npm run check`: sintaxis JavaScript, referencias de recursos, IDs HTML, manifiesto y configuración Wrangler.
- `npm test`: pruebas de las 24 herramientas, lógica local, autenticación auxiliar, rutas Worker y contratos de imágenes.
- La compilación `wrangler deploy --dry-run` debe pasar antes de autorizar un despliegue real.

## Comprobaciones manuales pendientes

No se ha ejecutado una prueba real con las credenciales del propietario. Antes de desplegar, comprobar:

1. `GET /api/health` y presencia de variables.
2. Chat Gemini y fallback local.
3. Generación de imagen con cuenta verificada.
4. Edición con imagen adjunta.
5. Bienvenida única para cuenta Google verificada.
6. Rechazo de cuenta sin verificar, sesión revocada y saldo insuficiente.
7. Reembolso y estado de `generationJobs` cuando Gemini devuelve error.

Una prueba automatizada sin credenciales no demuestra que Gemini, Firebase Auth o Firestore estén configurados en la cuenta real.
