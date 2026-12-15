/**
 * Configuración central compartida entre el espacio (landing) y el espacio (app).
 */

export const SITE_CONFIG = {
  name: "Tessar Sports",
  shortName: "Tessar Sports",
  organization: "Tessar Studio",
  regionLaunch: "Huacho y expandiéndose",
  description:
    "Explora complejos deportivos, consulta horarios y reserva tu cancha con Tessar Sports, un producto de Tessar Studio. Si la sede solicita adelanto, paga directamente al complejo.",
  apiBaseUrl:
    process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080/api/v1",
  routes: {
    home: "/",
    explore: "/explorar",
    login: "/login",
    ownersAnchor: "#duenos",
  },
  media: {
    logo: "/Logotipo-tessarSport.png",
    heroDesktopMp4: "/media/hero-cancha-desktop-final.mp4",
    heroDesktopPoster: "/media/hero-poster-desktop-final.webp",
    heroMobileMp4: "/media/hero-cancha-mobile-final.mp4",
    heroMobilePoster: "/media/hero-poster-mobile-final.webp",
    ballDesktopMp4: "/media/balon-desarme-desktop-final.mp4",
    ballDesktopPoster: "/media/balon-poster-desktop-final.webp",
    ballMobileMp4: "/media/balon-desarme-mobile-final.mp4",
    ballMobilePoster: "/media/balon-poster-mobile-final.webp",
  },
} as const;
