"use client";

import { useEffect, useRef, useState } from "react";
import { SITE_CONFIG } from "@/shared/site-config";

const styleId = "fdp-splash-styles";

// Enable the overlay before the page is painted without changing React's HTML.
const startSplash = `
(() => {
  const force = new URLSearchParams(location.search).get("splash") === "1";
  const key = "fdp_splash_seen_v1";

  try {
    if (!force && sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    if (!force) return;
  }

  document.getElementById("${styleId}")?.sheet?.insertRule(".fdp-splash { --fdp-splash-display: block; }");
})();
`;

const splashStyles = `
  .fdp-splash {
    display: var(--fdp-splash-display, none);
    animation: fdp-splash-exit 250ms cubic-bezier(.22, 1, .36, 1) 1350ms forwards;
  }

  .fdp-splash .fdp-splash-scene {
    padding: max(1rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right))
      max(1rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left));
    background: radial-gradient(ellipse at 50% 43%, #0B2239 25%, #061524 85%);
    animation: fdp-splash-zoom 250ms cubic-bezier(.22, 1, .36, 1) 1350ms forwards;
  }

  .fdp-splash .fdp-splash-halo {
    background:
      radial-gradient(ellipse at 44% 44%, #12469680, transparent 67%),
      radial-gradient(ellipse at 72% 63%, #16A34A36, transparent 55%);
    animation: fdp-splash-halo 1050ms ease-out both;
  }

  .fdp-splash .fdp-splash-logo {
    transform-style: preserve-3d;
    animation: fdp-splash-arrive 850ms cubic-bezier(.22, 1, .36, 1) both;
  }

  .fdp-splash .fdp-splash-face {
    background: url("${SITE_CONFIG.media.logo}") center / contain no-repeat;
    transform: translateZ(1px);
  }

  .fdp-splash .fdp-splash-sheen {
    mask: url("${SITE_CONFIG.media.logo}") center / contain no-repeat;
    transform: translateZ(2px);
  }

  .fdp-splash .fdp-splash-sheen::after {
    position: absolute;
    inset: 0;
    content: "";
    background: linear-gradient(112deg, transparent 37%, #ffffffa3 50%, transparent 63%);
    animation: fdp-splash-sweep 600ms cubic-bezier(.22, 1, .36, 1) 450ms both;
  }

  .fdp-splash .fdp-splash-shadow {
    background: radial-gradient(ellipse, #061524c9, transparent 72%);
    animation: fdp-splash-shadow 850ms cubic-bezier(.22, 1, .36, 1) both;
  }

  .fdp-splash .fdp-splash-brand {
    animation: fdp-splash-reveal 600ms cubic-bezier(.22, 1, .36, 1) 500ms both;
  }

  .fdp-splash .fdp-splash-progress {
    transform-origin: left;
    animation: fdp-splash-progress 850ms cubic-bezier(.22, .68, .42, 1) 500ms both;
  }

  @keyframes fdp-splash-arrive {
    from { opacity: 0; transform: perspective(1100px) translateX(-24px) rotateY(-22deg) rotateX(8deg) scale(.86); }
    22% { opacity: 1; }
    to { opacity: 1; transform: perspective(1100px) translateX(0) rotateY(0) rotateX(0) scale(1); }
  }

  @keyframes fdp-splash-sweep {
    from { opacity: 0; transform: translateX(-65%); }
    36% { opacity: .7; }
    to { opacity: 0; transform: translateX(65%); }
  }

  @keyframes fdp-splash-halo {
    from { opacity: .35; transform: scale(.94); }
    68% { opacity: 1; }
    to { opacity: .76; transform: scale(1); }
  }

  @keyframes fdp-splash-shadow {
    from { opacity: .25; transform: translateX(-16px) scaleX(.8); }
    to { opacity: .8; transform: translateX(0) scaleX(1); }
  }

  @keyframes fdp-splash-reveal {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }

  @keyframes fdp-splash-progress {
    from { transform: scaleX(0); }
    to { transform: scaleX(1); }
  }

  @keyframes fdp-splash-exit {
    from { opacity: 1; }
    to { opacity: 0; visibility: hidden; }
  }

  @keyframes fdp-splash-zoom {
    to { transform: scale(1.03); }
  }

  @media (prefers-reduced-motion: reduce) {
    .fdp-splash { animation-duration: 200ms; animation-delay: 0ms; }
    .fdp-splash :is(.fdp-splash-scene, .fdp-splash-halo, .fdp-splash-logo,
      .fdp-splash-shadow, .fdp-splash-brand, .fdp-splash-progress),
    .fdp-splash .fdp-splash-sheen::after { animation: none; }
    .fdp-splash .fdp-splash-sheen { display: none; }
  }
`;

export function AppSplash() {
  const overlay = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    let active = true;
    const animations = overlay.current?.getAnimations() ?? [];

    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (active) setMounted(false);
    });

    return () => {
      active = false;
    };
  }, []);

  if (!mounted) return null;

  return (
    <>
      <style id={styleId}>{splashStyles}</style>
      <script dangerouslySetInnerHTML={{ __html: startSplash }} />
      <div
        ref={overlay}
        aria-hidden="true"
        className="fdp-splash pointer-events-none fixed inset-0 z-[100] min-h-dvh overflow-clip"
      >
        <div className="fdp-splash-scene absolute inset-0 grid place-items-center">
          <svg
            className="absolute top-1/2 left-1/2 h-auto w-[min(92vw,58rem)] -translate-x-1/2 -translate-y-1/2 opacity-[0.05]"
            viewBox="0 0 800 496"
            fill="none"
            stroke="white"
            strokeWidth="1"
          >
            <rect x="1" y="1" width="798" height="494" rx="18" />
            <path d="M400 1v494M1 118h118v260H1m798-260H681v260h118M1 190h48v116H1m798-116h-48v116h48" />
            <circle cx="400" cy="248" r="80" />
            <circle cx="400" cy="248" r="3" fill="white" />
          </svg>
          <div className="fdp-splash-halo absolute h-[min(74vw,24rem)] w-[min(100vw,42rem)]" />

          <div className="relative flex flex-col items-center text-center text-white">
            <div className="relative">
              <div className="fdp-splash-shadow absolute -bottom-2 left-[14%] h-5 w-[76%]" />
              <div className="fdp-splash-logo relative aspect-[32/21] w-32 lg:w-40">
                <div className="fdp-splash-face absolute inset-0" />
                <div className="fdp-splash-sheen absolute inset-0" />
              </div>
            </div>

            <div className="fdp-splash-brand mt-5 flex flex-col items-center lg:mt-6">
              <p className="text-2xl leading-tight font-semibold tracking-tight lg:text-3xl">
                {SITE_CONFIG.shortName}
              </p>
              <p className="mt-2 text-[10px] leading-none font-bold tracking-[0.34em] text-[#16A34A]">
                PERÚ
              </p>
              <div className="mt-5 h-[1.5px] w-16 overflow-hidden rounded-full bg-white/15 lg:mt-6">
                <div className="fdp-splash-progress h-full bg-linear-to-r from-[#124696] to-[#16A34A]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
