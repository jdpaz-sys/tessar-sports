# Portal y paneles de Tessar Sports

El grupo `src/app/(app)` monta vistas de este directorio. La landing pertenece al grupo hermano `(landing)`. El cliente en `api/` consume la API Go. La autorización definitiva corresponde a Go y a las consultas filtradas por usuario y sede.

| Acceso | Funciones |
|---|---|
| Invitado | `/explorar`, ficha por slug, disponibilidad, tarifas, fotos, modalidades, condiciones y reseñas. La intro pertenece al portal público. |
| Jugador | Identificación al reservar, selección de turno recuperable, `/cuenta`, `/mis-reservas`, comprobantes, QR y reseña de una reserva propia completada. |
| Dueño | `/dueno`, configuración de sedes autorizadas, agenda, validación, escaneo, reportes y plan. |
| Recepción | Acceso operativo a validación y escaneo, sujeto a su sede y a rutas específicas de la API. |
| Superadministrador | Acceso independiente por `/admin/acceso`. Gestión global de complejos, planes y solicitudes de pago SaaS. |

Conservar los identificadores de sesión y selección existentes. Para cambios del flujo de acceso, verificar el retorno al turno tras iniciar sesión y el aislamiento por rol y sede.

La ficha recupera el pago desde el detalle autenticado. El recordatorio local guarda los dos UUID, el slug y el vencimiento. Mis reservas separa las terminales ocultas de la lista habitual. El historial de sede conserva su propia vista. La [guía de desarrollo](../../../README.md) detalla el requisito de migración y la retención.
