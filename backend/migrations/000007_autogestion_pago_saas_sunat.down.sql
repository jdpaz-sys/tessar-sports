BEGIN;
DROP TABLE solicitudes_suscripcion;
DROP TABLE config_pago_saas;
DROP FUNCTION fn_proteger_solicitud_saas();
DROP FUNCTION fn_auditar_config_pago_saas();
DROP FUNCTION fn_saas_ruc_valido(text);
COMMIT;
