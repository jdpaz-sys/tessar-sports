import { useId } from "react";

export function FondoExplorar() {
  const id = useId();

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 hidden h-[min(100%,100dvh)] overflow-hidden select-none lg:block">
      <svg
        viewBox="0 0 800 475"
        fill="none"
        className="absolute bottom-0 left-0 w-[min(65rem,63vw)]"
      >
        <defs>
          <radialGradient id={`${id}-esfera`} cx=".36" cy=".24" r=".82">
            <stop stopColor="white" />
            <stop offset=".55" stopColor="#F7FAFC" />
            <stop offset=".83" stopColor="#E2E8F0" />
            <stop offset="1" stopColor="#94A3B8" />
          </radialGradient>
          <linearGradient id={`${id}-panel`} x1="18" y1="193" x2="180" y2="424" gradientUnits="userSpaceOnUse">
            <stop stopColor="#124696" stopOpacity=".23" />
            <stop offset="1" stopColor="#0B2239" stopOpacity=".65" />
          </linearGradient>
          <linearGradient id={`${id}-curva`} x1="0" y1="460" x2="707" y2="226" gradientUnits="userSpaceOnUse">
            <stop stopColor="#16A34A" stopOpacity=".27" />
            <stop offset=".6" stopColor="#124696" stopOpacity=".1" />
            <stop offset="1" stopColor="#124696" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={`${id}-sombra`}>
            <stop stopColor="#0B2239" stopOpacity=".18" />
            <stop offset="1" stopColor="#0B2239" stopOpacity="0" />
          </radialGradient>
          <clipPath id={`${id}-recorte`}>
            <circle cx="99" cy="360" r="170" />
          </clipPath>
        </defs>
        <path d="M-60 337C76 131 390 43 704 176C428 117 161 221 54 475H-60Z" fill={`url(#${id}-curva)`} opacity=".32" />
        <path d="M-43 365C94 189 379 114 681 209M-25 390C140 232 429 190 750 263M124 470C283 344 523 290 800 318" stroke={`url(#${id}-curva)`} strokeWidth="2" />
        <ellipse cx="145" cy="456" rx="248" ry="33" fill={`url(#${id}-sombra)`} />
        <g clipPath={`url(#${id}-recorte)`} opacity=".65">
          <circle cx="99" cy="360" r="170" fill={`url(#${id}-esfera)`} />
          <path d="M25 193Q61 181 115 195L106 231Q67 237 30 264L-12 241Z M200 227Q254 251 267 311L242 331L187 293L177 258Z M15 332L75 290L134 333L120 397L45 415L6 374Z M196 405L250 384L275 423L246 489L195 481L167 448Z M-62 390L-20 384L22 437L-1 505L-57 487Z" fill={`url(#${id}-panel)`} />
          <path d="M30 264Q12 296 15 332M106 231Q151 229 177 258M75 290Q112 268 187 293M134 333Q192 317 242 331Q251 357 250 384M120 397Q159 428 167 448M45 415Q34 430 22 437M195 481Q134 499 70 484L22 437" stroke="#0B2239" strokeOpacity=".19" strokeWidth="2.5" />
          <path d="M-21 290C54 196 177 181 250 252" stroke="white" strokeOpacity=".67" strokeWidth="4" />
        </g>
        <path d="M-56 416C104 511 280 371 464 346C322 385 220 508 57 500L-56 488Z" fill={`url(#${id}-curva)`} opacity=".76" />
      </svg>
    </div>
  );
}
