export function FondoExplorar() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 hidden h-[min(100%,100dvh)] overflow-hidden select-none lg:block">
      <svg
        viewBox="0 0 680 300"
        fill="none"
        className="absolute bottom-4 left-0 w-[min(48rem,43vw)] opacity-[0.10] [mask-image:radial-gradient(ellipse_at_20%_72%,black,transparent_72%)]"
      >
        <g strokeWidth="1.5">
          <path d="M-38 300 217 56H612L348 300M89 300 348 56M216 300 480 56" stroke="#0B2239" />
          <path d="M28 238H414M106 162H495M174 96H567" stroke="#124696" />
          <path d="M-28 282C74 177 234 124 452 129M-9 306C102 200 270 149 494 153" stroke="#16A34A" />
        </g>
      </svg>
      <svg
        viewBox="0 0 680 280"
        fill="none"
        className="absolute right-0 bottom-6 w-[min(46rem,41vw)] opacity-[0.09] [mask-image:radial-gradient(ellipse_at_84%_76%,black,transparent_72%)]"
      >
        <g strokeWidth="1.5">
          <path d="M275 280 109 112H497L691 280M467 280 303 112M199 203H601" stroke="#0B2239" />
          <path d="M85 236C170 127 305 70 477 70H680M115 255C201 150 326 101 495 101H680" stroke="#124696" />
          <path d="M504 123C471 164 469 225 511 280M423 122C393 162 394 227 438 280" stroke="#16A34A" />
        </g>
      </svg>
    </div>
  );
}
