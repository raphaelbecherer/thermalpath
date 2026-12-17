const TICKS = Array.from({ length: 36 }, (_, i) => i * 10);

/** The big arrow to the next target; rotation in degrees clockwise from straight up. */
export function Arrow({ deg, animate }: { deg: number | null; animate: boolean }) {
  return (
    <svg
      viewBox="-50 -50 100 100"
      role="img"
      aria-hidden={deg === null}
      data-testid="fly-arrow"
      data-rotation={deg === null ? '' : Math.round(deg)}
      className="h-full max-h-[30vh] w-full md:max-h-[40vh]"
    >
      <defs>
        <linearGradient
          id="tp-arrow"
          x1="0"
          y1="-1"
          x2="0"
          y2="1"
          gradientUnits="objectBoundingBox"
        >
          <stop offset="0" stopColor="#ffb27a" />
          <stop offset="1" stopColor="#ff7a2e" />
        </linearGradient>
        <radialGradient id="tp-dial">
          <stop offset="0.6" stopColor="#0b141c" stopOpacity="0" />
          <stop offset="1" stopColor="#16212b" stopOpacity="0.9" />
        </radialGradient>
      </defs>
      <circle r="47" fill="url(#tp-dial)" stroke="#2b3d4d" strokeWidth="1" />
      {TICKS.map((a) => (
        <line
          key={a}
          x1="0"
          y1={a % 90 === 0 ? -47 : -47}
          x2="0"
          y2={a % 90 === 0 ? -41 : -44}
          stroke={a === 0 ? '#ff8a3d' : '#5b7286'}
          strokeWidth={a % 90 === 0 ? 1.6 : 0.8}
          strokeLinecap="round"
          transform={`rotate(${a})`}
        />
      ))}
      {deg !== null && (
        <g
          style={{
            transform: `rotate(${deg}deg)`,
            transition: animate ? 'transform 0.6s ease-out' : 'none',
          }}
        >
          <path
            d="M0,-38 L22,26 L0,13 L-22,26 Z"
            fill="url(#tp-arrow)"
            stroke="#ffd2ad"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path d="M0,-38 L0,13 L-22,26 Z" fill="#000" opacity="0.18" />
        </g>
      )}
    </svg>
  );
}
