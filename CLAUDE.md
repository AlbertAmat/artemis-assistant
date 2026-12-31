# Asistente personal (Node 20+)

Pendiente: probar contra los servicios reales; música en el Echo; Wazuh.

Reglas:
- Borrar, enviar o descargar exige confirmación comprobada en código, nunca por el LLM.
- Herramientas que devuelven contenido ajeno llevan `untrusted: true`.
- Sin shell ni socket de Docker. Un solo contenedor, sin compose.
- Todo lo persistente va cifrado con la clave maestra; toda acción se registra.
- `npm test` antes de dar algo por hecho.
