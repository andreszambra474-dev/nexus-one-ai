# Nexa One AI

Aplicación web móvil con 24 herramientas, chat de texto Gemini, generación/edición de imágenes con FLUX en Cloudflare Workers AI, autenticación Firebase y control de uso en Firestore.

## Arquitectura

- Frontend estático: `public/`.
- Backend: Cloudflare Workers, punto de entrada `src/index.js`.
- Configuración de despliegue: `wrangler.jsonc`.
- Autenticación: Firebase Authentication; el Worker verifica los ID tokens.
- Créditos y trabajos: Firestore REST desde el Worker, usando una cuenta de servicio guardada como secreto.
- IA de texto: Gemini API llamada desde el Worker. La clave privada nunca se envía al navegador.
- Imágenes: FLUX.1 Schnell para generación rápida y FLUX.2 Klein 9B para generación y edición, invocados con el binding `AI` nativo de Cloudflare Workers AI. No se requiere una clave API de OpenAI ni de FLUX.

## Desarrollo y pruebas

Requiere Node.js 22 o posterior.

```sh
npm install
npm run dev
npm run check
npm test
```

Wrangler sirve la app y las rutas API localmente. Para una compilación de comprobación sin publicar:

```sh
npx wrangler deploy --dry-run
```

## Despliegue en Cloudflare

El repositorio conectado es `andreszambra474-dev/nexus-one-ai`. El nombre del Worker es un identificador técnico; la marca visible de la aplicación es **Nexa One AI**.

En Cloudflare Workers & Pages, conecta el repositorio, deja vacío el comando de compilación y utiliza `npx wrangler deploy` como comando de despliegue. La configuración de `wrangler.jsonc` publica `public/` y enruta `/api/*` al Worker.

Configura las variables y secretos indicados en [docs/IMAGE_SERVER_SETUP.md](docs/IMAGE_SERVER_SETUP.md) antes de desplegar. No publiques hasta comprobar que todas están configuradas y que pasan las pruebas.

## Rutas API

| Ruta | Función |
| --- | --- |
| `POST /api/chat` | Chat y generación de contenido para las 24 herramientas; fallback secuencial entre cuatro modelos Gemini y modo local. |
| `POST /api/generate-image` | Generación, edición y bienvenida con FLUX.1 Schnell / FLUX.2 Klein 9B; exige sesión Firebase verificada y reserva de uso. |
| `GET /api/health` | Diagnóstico de configuración sin exponer secretos. |

## Estado

- Migración del backend a Workers: implementada en la rama de trabajo; pendiente validación completa y despliegue.\n- Fallback de chat: Gemini 3.6 Flash → 3.8 Flash → 4 Hydrogen → 3.5 Flash; errores permanentes de clave/permisos no reintentan.
- Firebase ID token: firma, emisor, audiencia, expiración, usuario deshabilitado y revocación comprobados.
- Créditos: escrituras Firestore con precondiciones de versión para evitar reservas concurrentes duplicadas.
- Pagos PayPal: no implementados ni activados.
- Sincronización de proyectos entre dispositivos: pendiente.
- Prueba real con credenciales del propietario y validación en Android: pendiente.

## Seguridad

Nunca guardes en GitHub, archivos públicos o mensajes: claves de Gemini, JSON de cuenta de servicio, tokens o contraseñas. Usa Cloudflare Secrets. Las reglas de Firestore deben impedir que el cliente escriba en `users` y `generationJobs`; los cambios de créditos y planes pertenecen al servidor.
