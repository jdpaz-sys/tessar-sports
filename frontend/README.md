# Frontend de Tessar Sports

Desde este directorio, usar pnpm 10.34.7. Instalar con `pnpm install --frozen-lockfile`, iniciar con `pnpm dev` y abrir `http://localhost:3000`. La landing empresarial está en `/`. La exploración anónima comienza en `/explorar`. Las páginas se definen en `src/app`.

El cliente usa `NEXT_PUBLIC_API_URL` durante la compilación. El servidor Go debe admitir el origen web en CORS. Definir también `NEXT_PUBLIC_SITE_URL` para metadatos absolutos. Las fuentes Bricolage Grotesque, Manrope y JetBrains Mono se obtienen mediante next/font en el build.

Verificar con `pnpm exec tsc --noEmit`, `pnpm lint` y `pnpm build`. Iniciar la compilación de producción con `pnpm start`. Ver [configuración de servicios](../README.md) y [fronteras del portal](src/webapp/README.md).
