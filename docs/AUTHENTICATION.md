# Firebase Authentication y Worker

## Acceso del usuario

La interfaz usa Firebase Authentication desde `public/js/auth.js`. Mantiene los métodos de correo/contraseña, Google, invitado y enlace por correo. El SDK gestiona la sesión en el navegador y proporciona un ID token al llamar al backend.

## Verificación en servidor

`src/firebase-rest.js` valida los tokens antes de permitir operaciones de imagen:

1. Comprueba estructura JWT y algoritmo RS256.
2. Verifica la firma con las claves públicas de Firebase Secure Token.
3. Comprueba `aud`, `iss`, `sub`, `exp`, `iat` y `auth_time`.
4. Consulta Identity Toolkit para rechazar cuentas deshabilitadas y tokens revocados.
5. Comprueba correo verificado y proveedor Google cuando la operación es la bienvenida.

El backend no confía en campos de identidad enviados por el navegador. El UID se extrae de los claims firmados.

## Secretos

- `GEMINI_API_KEY`: secreto del Worker.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: secreto del Worker.
- `FIREBASE_WEB_API_KEY`: variable del Worker para Identity Toolkit.
- `FIREBASE_PROJECT_ID`: variable del Worker que debe coincidir con la cuenta de servicio.

No se almacenan contraseñas de usuarios ni tokens en los proyectos locales. Nunca añadas claves privadas o JSON de cuenta de servicio a la carpeta pública o al repositorio.

## Alcance

Autenticación no equivale a suscripción: PayPal y la verificación de pagos no están implementados. Los proyectos y borradores siguen guardándose localmente en el navegador, no sincronizados por UID.
