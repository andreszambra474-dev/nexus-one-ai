> En v0.11 la generación de texto usa `/api/chat` con la clave de servidor; el contenido de este documento sobre App Check corresponde al laboratorio heredado y ya no es obligatorio.

# Autenticación, solicitudes y credenciales

Descripción del código de la versión 0.10.0. La presencia de una integración no confirma que la configuración remota o los proveedores estén habilitados. No se han utilizado cuentas reales durante las pruebas de esta entrega.

## Componentes

| Componente | Código | Función |
| --- | --- | --- |
| Interfaz de acceso | `public/index.html`, sección Perfil | Recoge correo/contraseña y ofrece Google, invitado y enlace de acceso |
| Configuración pública | `public/js/config.js` | Identifica la aplicación Firebase `nexaone-ai`; centraliza SDK y modelo |
| Adaptador de identidad | `public/js/auth.js`, `startAuth` | Carga el SDK, configura persistencia y conecta cada botón con Firebase |
| Estado de sesión | `onAuthStateChanged` | Actualiza el usuario y la verificación del correo en pantalla |
| Protección de solicitudes de IA | `public/js/ai.js`, `init`, `request` | Inicializa App Check, obtiene un token y solicita texto mediante Firebase AI Logic |
| Datos locales | `app.js`, `storage.js` | Conserva proyectos y borradores en el navegador; no están aislados por UID |

## Flujo de acceso

1. Al cargar la página, `startAuth()` importa el SDK y reutiliza la aplicación Firebase predeterminada si ya existe.
2. `setPersistence(auth, browserLocalPersistence)` configura una sesión que permanece en ese navegador hasta cerrar sesión explícitamente. La persistencia es propia de ese dominio.
3. Correo/contraseña: `signInWithEmailAndPassword`; registro: `createUserWithEmailAndPassword`, seguido de `sendEmailVerification`.
4. Google: `signInWithPopup`. Invitado: `signInAnonymously`.
5. Si el usuario es anónimo, crear cuenta o usar Google vincula credenciales mediante `linkWithCredential` o `linkWithPopup`. Los controles permanecen visibles para permitir esa conversión.
6. `onAuthStateChanged` refleja la identidad en la interfaz. Esto no activa Premium ni asigna créditos.
7. `signOut` cierra la sesión local. No elimina la cuenta ni borra los proyectos del dispositivo.

Los campos de contraseña se vacían al terminar cada acción de autenticación, tanto si tuvo éxito como si falló. No hay código de la aplicación que guarde contraseñas o tokens de sesión en sus propios registros de proyectos.

## Enlace de acceso por correo

`sendSignInLinkToEmail` usa el origen y la ruta de la aplicación abierta, sin arrastrar parámetros de consulta. El dominio debe estar autorizado en Firebase. La dirección de correo se guarda temporalmente en `nexaone-auth-link-email`; si se abre en otro navegador, se solicita otra vez. Después de `signInWithEmailLink`, la aplicación elimina esa dirección y limpia los parámetros de la URL.

El método y el dominio deben habilitarse en la consola del propietario. La recuperación de contraseña y el envío de verificación también se delegan en Firebase.

## Flujo de una solicitud de IA

```mermaid
flowchart TD
  A[Usuario pulsa Generar] --> B{Configuración y límite local}
  B -->|Falta configuración| C[Mostrar estado]
  B -->|Disponible| D[App Check]
  D -->|Token obtenido| E[Firebase AI Logic]
  E --> F[Gemini]
  F --> G[Resultado editable y borrador local]
  D -->|Falla| C
  E -->|Falla| C
```

`init()` usa `ReCaptchaEnterpriseProvider` con una clave pública de sitio y activa la renovación automática del token de App Check. `request()` obtiene un token mediante `getToken(appCheck, false)` y luego llama a `model.generateContent(...)`.

Firebase Authentication y App Check cumplen funciones distintas. En esta versión, `request()` no exige una sesión de usuario ni verifica su plan. No hay middleware de servidor, verificación de ID token en un backend propio ni validación de pagos. Por ello esta versión sigue siendo un laboratorio.

La restricción de diez solicitudes diarias está en el navegador, es modificable y solo cuenta solicitudes exitosas. No es una defensa contra abuso ni una garantía de costos. App Check tampoco implementa las reglas comerciales de créditos o suscripción.

## Credenciales, tokens y almacenamiento

| Dato | Tratamiento en esta versión |
| --- | --- |
| Contraseña | Se entrega al SDK de Firebase para la operación y se limpia del formulario; no se incorpora a copias JSON |
| Estado y tokens de Firebase Auth | El SDK administra su persistencia y renovación; la app configura persistencia local |
| Configuración web de Firebase | Pública, en `config.js`; identifica el proyecto, no autoriza por sí sola al usuario |
| Clave pública de App Check | Guardada en `nexaone-appcheck-public-site-key` en el navegador |
| Token de App Check | Utilizado por el SDK; el código no lo imprime ni lo incluye en las copias de proyectos |
| Correo para enlace de acceso | Temporalmente en almacenamiento local; se elimina tras completar el enlace |
| Proyectos, preferencias y borradores | Almacenamiento local del navegador, compartido por usuarios que utilicen ese mismo perfil y dominio |
| Secretos de Gemini/PayPal o cuenta de servicio | No deben añadirse al cliente; el backend comercial aún no existe |

Los diagnósticos pasan por `safeError()` para ocultar URLs, patrones de claves y tokens. Esto reduce filtraciones accidentales, pero no sustituye una revisión de seguridad ni el control de errores en un servidor.

## Pendiente antes de operar con pagos

Implementar autorización en servidor, almacenamiento por UID, transacciones de créditos, verificación de webhooks de PayPal, límites de costo y una regla persistente e idempotente para la imagen de bienvenida. Las pruebas actuales no acreditan estos controles porque no existen todavía.

## Fuentes oficiales consultadas

- [Persistencia de Firebase Authentication](https://firebase.google.com/docs/auth/web/auth-state-persistence)
- [Acceso con enlace por correo](https://firebase.google.com/docs/auth/web/email-link-auth)
- [Configuración y claves API de Firebase](https://firebase.google.com/docs/projects/api-keys)
- [Versiones del SDK JavaScript](https://firebase.google.com/support/release-notes/js)
- [Modelos admitidos por Firebase AI Logic](https://firebase.google.com/docs/ai-logic/models)

La documentación de Firebase distingue claves públicas de configuración de los controles de autorización. Las restricciones de API, las reglas de datos y App Check deben revisarse en el proyecto real. Aquí no se ha inspeccionado ni cambiado esa configuración.
