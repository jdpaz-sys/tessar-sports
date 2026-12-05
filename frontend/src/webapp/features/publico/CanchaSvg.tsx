export function CanchaSvg({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 480 350"
      fill="none"
      className={`pointer-events-none select-none ${className}`}
    >
      <g transform="translate(15 88) rotate(-24 220 110)" strokeWidth="3">
        <g stroke="#0B2239">
          <rect x="0" y="0" width="440" height="220" rx="32" />
          <path d="M220 0v220M0 30h440M0 190h440M86 30v160m268-160v160" />
          <circle cx="220" cy="110" r="42" />
        </g>
        <g stroke="#16A34A">
          <path d="M0 64h64v92H0m440-92h-64v92h64M64 69a54 54 0 0 1 0 82m312-82a54 54 0 0 0 0 82" />
          <path d="M26 0v220M414 0v220" />
        </g>
      </g>
    </svg>
  );
}
