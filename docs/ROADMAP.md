# Próximos hitos de Nexa One AI

## Migración a Cloudflare

- [x] Crear configuración Wrangler y entrada Worker.
- [x] Migrar chat, herramientas y diagnóstico.
- [x] Migrar generación/edición de imágenes.
- [x] Verificar Firebase ID tokens y cuentas deshabilitadas/revocadas.
- [x] Adaptar reservas, finalización y reembolso de créditos mediante Firestore REST con precondiciones.
- [x] Retirar archivos de backend del hosting anterior.
- [ ] Ejecutar CI sobre el último commit y corregir cualquier fallo.
- [ ] Configurar secretos y variables en Cloudflare.
- [ ] Ejecutar pruebas de humo con Firebase y Gemini reales.
- [ ] Desplegar y validar dominio, autenticación, chat, imágenes y créditos.

## Producto

- [ ] Implementar PayPal y validar webhooks en servidor.
- [ ] Sincronizar proyectos por UID con reglas de acceso y migración explícita desde almacenamiento local.
- [ ] Completar interfaz en inglés y portugués.
- [ ] Probar Android real, navegadores móviles y accesibilidad.
- [ ] Añadir rate limiting global (Cloudflare Rate Limiting o Durable Objects).
- [ ] Evaluar almacenamiento de imágenes en R2/Storage en lugar de respuestas base64.
