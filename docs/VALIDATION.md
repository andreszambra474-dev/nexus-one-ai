# Validación de la entrega 0.10.0

Fecha original: 30 de octubre de 2026. Actualizado: 24 de noviembre de 2026 (v0.11.0).

## Comprobaciones ejecutadas

- `npm run check`: sintaxis de los archivos JavaScript, existencia de recursos HTML, identificadores únicos y manifiesto. Resultado: correcto.
- `npm test`: 22 pruebas de catálogo, cálculos, duraciones, prompts, importación, borradores, ocultación de datos, contrato del chat, prompts de las 24 herramientas, health check, modos de imagen y una prueba HTTP del servidor local. Resultado: 22 correctas.
- Navegador de prueba: pantalla inicial, catálogo de 24 herramientas y apertura del editor.
- Generación de una plantilla de guion de 30 segundos; resultado editable con cierre de frase completo.
- Guardado de un proyecto, recarga de la página y reapertura del proyecto con su contenido.

## Límites de esta validación

No se han probado en vivo registro o acceso con cuentas de Firebase, App Check, una respuesta de Gemini, generación de imágenes, PayPal, descuento de créditos ni sincronización entre dispositivos. No se ha probado una instalación en un teléfono Android real. Las pruebas locales no demuestran el funcionamiento de esos servicios.

La configuración pública de Firebase y el modelo se conservaron de la v0.9. El código comercial y los controles de servidor indicados como pendientes no existen en esta entrega. No se ha desplegado sobre el sitio de Netlify existente.

## Comprobaciones añadidas en v0.11.0

- `npm run check`: sintaxis de 14 archivos JavaScript (incluidas las Functions y el núcleo compartido), recursos HTML, IDs únicos y manifiesto. Correcto.
- `npm test`: 20/20 pruebas correctas, sin llamadas a servicios externos.
- Prueba HTTP local: `GET /` sirve la app, `POST /api/chat` responde en modo local sin secretos, un cuerpo vacío devuelve 400 y `POST /api/generate-image` devuelve `IMAGE_SERVICE_NOT_CONFIGURED` cuando no hay clave.
- Las 24 herramientas siguen generando plantilla y los cálculos de presupuesto y precio conservan los valores aportados.
- No se han probado en vivo Gemini, Firebase Auth, App Check, la cuenta de servicio, Firestore ni pagos: requieren las credenciales del propietario del proyecto.

## Comprobación v0.11.1 de las 24 herramientas

- Se llamó a `POST /api/chat` con el ID y los campos de cada una de las 24 herramientas: **24/24 devolvieron contenido**.
- `GET /api/health` informa `GEMINI_API_KEY_MISSING` y `FIREBASE_ADMIN_MISSING` en este entorno, sin revelar claves.
- Al probar las 24 peticiones seguidas se detectó que el límite de 20/h para invitados bloqueaba la última herramienta. Se corrigió: el límite solo se aplica cuando existe API key y se elevó a 60/h invitados y 200/h sesiones verificadas.
