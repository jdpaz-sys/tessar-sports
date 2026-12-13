# Reglas Operativas del Agente — Tessar Sports (v0.1)

Reglas obligatorias para toda sesión de Antigravity (Carbon y Neon) en este repositorio. Consultar el README raíz y la guía del portal antes de aplicar requisitos históricos.

## 1. Disciplina de Repositorio y Estructura
- **Cero archivos innecesarios:** prohibido crear carpetas vacías, archivos placeholder, helpers "por si acaso" o código muerto.
- **Estructura plana sin sobreingeniería:** respetar la arquitectura modular plana implementada en `backend/internal/modules`. No introducir capas redundantes ni abstracciones especulativas.
- **Fuente de verdad funcional:** contrastar servicios, rutas, SQL y pruebas. Consultar el SRS como antecedente. Elevar contradicciones comerciales al responsable de producto.

## 2. Arquitectura Desacoplada Real
- **Backend en Go, Frontend en Next.js:** la API atiende `/api/v1/*` y Next.js sirve las páginas. El proxy de producción requiere validación independiente.
- **Prohibido crear proxies en Next.js:** nunca crear endpoints en `frontend/src/app/api/*` para reenviar peticiones a Go. El navegador/cliente consume directamente `/api/v1/*`.
- **Fuente de verdad transaccional:** PostgreSQL 16 + PostGIS resuelve aislamiento por `complejo_id` y anticolisión (`EXCLUDE USING gist`). Valkey es apoyo de caché, sesiones, rate limiting y TTL; nunca reemplaza las garantías ACID.

## 3. Reglas de Frontend y Estándar Visual
- **Gestor de paquetes exclusivo:** usar únicamente `pnpm`. Prohibido ejecutar `npm` o `yarn` o generar `package-lock.json` / `yarn.lock`.
- **Stack UI:** Next.js (App Router, TypeScript, PWA), Tailwind CSS, Leaflet, Lucide, GSAP y Lenis según el módulo.
- **Diseño atractivo, fluido y mobile-first:** priorizar microinteracciones limpias, legibilidad en móvil (flujo de reserva del jugador y validación en un clic del dueño) y cero límites artificiales de calidad visual.
- **Identidad:** © 2026 Tessar Sports · Un producto de Tessar Studio. Conservar logotipo y paleta: blanco `#FFFFFF`, lienzo `#F7FAFC`, marino `#0B2239`, azul `#124696`, verde `#16A34A`. Evitar morados y neones.
- **Autorización:** mantener exploración pública, reservas privadas del jugador, permisos del dueño por sede, recepción operativa y acceso global independiente. Exigir autorización en Go. Conservar pagos directos, validación previa a confirmación y claves técnicas compatibles.
- **Reservas en desarrollo:** conservar los límites comerciales de dos holds activos por jugador y 15 minutos de enfriamiento desde el último abandono al alcanzar cuatro en 30 minutos. Restaurar la papelera solo cambia la visibilidad. Conservar las reservas y sus auditorías incluso después de 72 horas en papelera.

## 4. Documentación Versionada y Ahorro de Tokens
- **Nunca inflar un `.md` indefinidamente:** mantener cada documento conciso, tabulado y dentro de su techo de líneas.
- **Versionado explícito:** al cambiar una regla, contrato o despliegue, actualizar la guía vigente y su evidencia. Cuando un documento crezca por cambios de fase o decisiones técnicas, crear nueva versión (`_v0.1.md` -> `_v0.2.md`) y actualizar el índice en el README raíz.
- **No duplicar el SRS:** conservar únicamente el PDF aprobado en `docs/srs/`.

## 5. Flujo Git Seguro (No Destructivo)
- **Autoría local:** los commits deben registrarse bajo `jdpaz-sys` (`user.name` y `user.email` locales configurados y verificados).
- **Preparación explícita:** prohibido `git add .` o `git add -A`; siempre preparar rutas explícitas (`git add ruta/archivo`).
- **Commits semánticos:** usar prefijos `docs:`, `feat:`, `fix:`, `chore:`, `refactor:`, `test:` con mensajes breves en español o inglés consistente.
- **Comandos prohibidos:** nunca ejecutar `git reset --hard`, `git push --force`, `git push -f`, `git clean -fd` ni reescribir historia publicada.

## 6. Compuertas de Verificación Obligatorias
Cuando exista código en el repositorio, ningún cambio se da por terminado sin pasar en verde:
- **Backend (Go):** `go vet ./...` y `go build ./...` (y `go test ./...` cuando existan pruebas).
- **Frontend (Next.js):** `pnpm build` más `pnpm lint` y `pnpm exec tsc --noEmit`.
- **Privacidad y negocio:** verificar que jamás se persistan coordenadas GPS del jugador ni se intermedien cobros de reservas.
