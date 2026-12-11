# Cambios

## 0.11.1 — 2026-11-24

- Las 24 herramientas ahora generan con Gemini desde el servidor: el botón «Generar con Gemini» envía el ID y los campos a `/api/chat`, sin exigir App Check.
- Añadido `netlify/lib/ai-core.mjs` con una regla experta por herramienta y respuesta local de respaldo para las 24.
- Añadido `/api/health` y el botón «Diagnosticar servidor», que reporta clave Gemini, formato, Firebase Admin y coincidencia de proyecto sin mostrar secretos.
- Los errores de Gemini ahora muestran código HTTP y causa probable (API key inválida, permisos, cuota, modelo, formato).
- El laboratorio de App Check queda como opcional: usar una GEMINI_API_KEY en ese campo ahora muestra una advertencia explícita.
- Ampliadas las pruebas a 22 casos: prompts de las 24 herramientas, fallback por herramienta, health y errores de Gemini.

## 0.11.0 — 2026-11-24

- Añadido el asistente NexaOne AI 24/7: chat flotante, sugerencias, historial local, copia, envío al editor y adjunción de imágenes.
- El chat usa Gemini desde el servidor cuando hay `GEMINI_API_KEY`; si falla o no hay clave, responde en modo local claramente identificado.
- Añadido `netlify/functions/chat.mjs` con identidad experta, validación de historial, límite por hora y degradación segura.
- Reescrito `generate-image.mjs`: genera imágenes, edita con imagen adjunta y entrega una sola imagen de bienvenida por cuenta verificada con Google, con reserva y reembolso en Firestore.
- Añadido `netlify/lib/ai-core.mjs`: prompts, extracción de respuestas, validación de tokens y helpers compartidos sin secretos.
- Añadido el estudio de imágenes con pestañas Generar, Editar y Bienvenida, más vista previa local cuando el servidor no está configurado.
- El servidor de desarrollo expone `/api/chat` y `/api/generate-image` con el mismo código de producción; `netlify.toml` publica esas rutas.
- `auth.js` emite el evento `nexaone:auth` con proveedor, verificación y token para sincronizar el chat y la bienvenida.
- Actualizada la documentación de configuración y ampliadas las pruebas a 20 casos, incluida una prueba HTTP del servidor.

## 0.10.0 — 2026-10-30

- Recuperada la base 0.9 sin reemplazar su archivo original.
- Separados interfaz, estilos, catálogo, generadores, almacenamiento, autenticación e IA en archivos propios.
- Añadidos servidor de desarrollo, comandos de comprobación y pruebas sin dependencias de terceros.
- Los borradores capturan la herramienta y el contenido al programar el guardado; navegar ya no mezcla resultados.
- Las copias JSON se validan y se combinan conservando los proyectos existentes.
- Corregida la duración de calendarios, objetivos y planes de estudio cortos.
- Añadido 720p a los prompts locales de video.
- Corregido el corte del guion local para que termine con una frase completa.
- Un invitado conserva acceso a los controles para vincular su cuenta.
- Eliminado el dominio fijo del enlace de acceso; ahora usa la dirección de la app abierta.
- Limpiados los campos de contraseña tras cada acción; ocultados datos sensibles comunes en diagnósticos.
- Si los SDK externos no cargan, se muestra el estado y las herramientas locales siguen disponibles.
- Conservados los tres precios y la única imagen de bienvenida como funciones comerciales pendientes.
- Sin despliegue a Netlify ni activación de pagos o imágenes reales.
