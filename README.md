# Tessar Sports

Plataforma multideportiva de Tessar Studio. El visitante explora sedes publicadas. El jugador reserva y paga directamente al complejo cuando corresponde. Cada sede valida sus operaciones. El equipo de Tessar Studio administra las suscripciones del producto.

**© 2026 Tessar Sports · Un producto de Tessar Studio**

## Arquitectura y desarrollo local

| Capa | Implementación |
|---|---|
| Web | Next.js 16.4.6, React 19.3.0, TypeScript, Tailwind 4.3.3, Leaflet y Lucide. Landing en `frontend/src/landing`, portal y paneles en `frontend/src/webapp`. |
| API | Go 1.27.3, Chi y pgx. `backend/cmd/api` monta los módulos de `backend/internal/modules` bajo `/api/v1`. El navegador llama a Go directamente. |
| Persistencia | PostgreSQL 16 con PostGIS 3.4. Migraciones numeradas en `backend/migrations`. El servicio Go usa almacenamiento local para archivos públicos y evidencias privadas. |
| Estado efímero | Valkey 8 mediante el cliente go-redis. Compose de desarrollo levanta PostgreSQL y Valkey. |

1. Crear configuraciones locales a partir de `infra/.env.example` y `backend/.env.example`. Generar secretos propios, alinear puertos, base, usuarios, contraseñas, orígenes CORS y directorio de archivos. Conservar configuraciones locales existentes.
2. Desde la raíz, iniciar los servicios con `docker compose --env-file infra/.env -f infra/docker-compose.dev.yml up -d`. En una base nueva de desarrollo, aplicar por orden los archivos `*.up.sql` con un cliente PostgreSQL que detenga la ejecución al primer error. Verificar las migraciones del entorno antes de actualizar una base existente.
3. Desde `backend`, ejecutar `go run ./cmd/api`. Desde `frontend`, usar `pnpm install --frozen-lockfile` y `pnpm dev`. Next usa normalmente el puerto 3000. El cliente usa por defecto `http://localhost:8080/api/v1`. Configurar `NEXT_PUBLIC_API_URL` y `NEXT_PUBLIC_SITE_URL` antes del build para otros orígenes.
4. Para validar cambios, consultar [las reglas de desarrollo](docs/reglas/agente_v0.1.md). Para desplegar el login por perfil, actualizar primero Go y luego el frontend. En reversión, retirar primero el cliente nuevo.

## Reservas y despliegue

El listado y la restauración de la papelera necesitan la migración 000008. La papelera conserva reservas y auditorías, también después de 72 horas. Antes de desplegar, aplicar 000008 si está pendiente e identificar y retirar cualquier instancia del worker anterior que ejecute la purga.

La recepción puede registrar la llegada con saldo pendiente. El cobro posterior se registra por separado y se consulta en el historial de la sede. Verificar ambos pasos con cuentas autorizadas en el entorno de aceptación.

## Evidencia y antecedentes

La [guía del portal](frontend/src/webapp/README.md) describe los accesos y el flujo de reservas. La [arquitectura inicial](docs/arquitectura_v0.2.md), la [bitácora](docs/estado_v0.1.md) y la [síntesis del SRS](docs/reglas/requisitos_v0.1.md) conservan las decisiones de sus respectivas fases. El PDF original se conserva en `docs/srs/`.
