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
      <circle r="47" fill="none" stroke="#4b6a7d" strokeWidth="2" />
      <circle
        r="47"
        fill="none"
        stroke="#f28c28"
        strokeWidth="2"
        strokeDasharray="1 7.2"
        opacity="0.5"
      />
      {deg !== null && (
        <g
          style={{
            transform: `rotate(${deg}deg)`,
            transition: animate ? 'transform 0.6s ease-out' : 'none',
          }}
        >
          <path
            d="M0,-44 L26,10 L8,4 L8,40 L-8,40 L-8,4 L-26,10 Z"
            fill="#f28c28"
            stroke="#fff"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </g>
      )}
    </svg>
  );
}
