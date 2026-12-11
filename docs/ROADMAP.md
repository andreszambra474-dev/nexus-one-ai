# Hitos (actualizado en v0.11.0)

Ya implementados en esta rama: asistente conversacional con degradación local, Functions de chat e imágenes, verificación Firebase Admin, welcome-image única con transacción, editor de imágenes y ruteo `/api/*`. Todavía requieren tus credenciales y pruebas en vivo.

## Plan original

## 1. Proyecto y acceso

- Crear el repositorio privado `nexaone-ai` en la cuenta de GitHub del propietario.
- Importar esta base y conservar el historial de cambios.
- Verificar dominios autorizados de Firebase y probar registro, Google, cierre de sesión, recuperación y enlace por correo con una cuenta de pruebas autorizada.
- Mantener la conexión a servicios externos separada de las funciones locales.

## 2. IA real y costos

- Validar App Check y una solicitud de texto a Gemini con la configuración y cuota del propietario.
- Incorporar una capa de servidor que compruebe usuario, plan, cuota e idempotencia antes de cada operación comercial.
- Medir costos reales antes de fijar los créditos incluidos en cada plan.
- Limitar solicitudes concurrentes, longitud de entrada y tamaño de salida.

## 3. Proyectos del usuario

- Guardar proyectos por UID en un servicio persistente con reglas de acceso.
- Migración explícita de proyectos locales y respaldo antes de trasladarlos.
- Resolver sincronización y conflictos sin borrar la versión del usuario.

## 4. Imágenes y suscripciones

- Confirmar un proveedor de imágenes y sus costos.
- Conceder una única imagen de bienvenida por cuenta verificada con control persistente de servidor.
- Implementar PayPal y comprobar suscripciones mediante eventos verificados en servidor.
- Aplicar precios acordados de US$2,99, US$5,99 y US$11,99 mensuales.
- Probar cancelaciones, pagos fallidos, renovaciones, reintentos y devolución de créditos ante fallos.

## 5. Experiencia móvil e internacional

- Completar interfaz en español, inglés y portugués.
- Diseñar caché offline con versionado antes de añadir un service worker.
- Probar en Android real, navegadores móviles, accesibilidad y tamaños pequeños.
- Publicar solo después de validar cuentas, costos, datos y las funciones anunciadas.
