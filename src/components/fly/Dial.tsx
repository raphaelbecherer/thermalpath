import { useTranslation } from 'react-i18next';
import { useShortWay } from './useShortWay';

const TICKS = Array.from({ length: 36 }, (_, i) => i * 10).filter((a) => a % 90 !== 0);
const LETTERS = [
  { point: 'N', at: 0 },
  { point: 'E', at: 90 },
  { point: 'S', at: 180 },
  { point: 'W', at: 270 },
] as const;

/**
 * The big arrow to the next target on a compass that turns with the glider: straight up is the
 * way it is flying. `deg` is the target's direction from there, clockwise.
 */
export function Dial({
  deg,
  heading,
  animate,
}: {
  deg: number | null;
  /** Null: not known, north is up. */
  heading: number | null;
  animate: boolean;
}) {
  const { t } = useTranslation();
  const arrow = useShortWay(deg);
  const rose = useShortWay(heading === null ? 0 : -heading) ?? 0;
  const turn = (a: number) => ({
    transform: `rotate(${a}deg)`,
    transition: animate ? 'transform 0.6s var(--ease-standard)' : 'none',
  });
  return (
    <svg
      viewBox="-104 -104 208 208"
      role="img"
      aria-hidden={deg === null}
      aria-label={t('fly.arrow')}
      data-testid="fly-arrow"
      data-rotation={deg === null ? '' : Math.round(deg)}
    >
      <circle r="94" fill="var(--color-hud-panel)" stroke="var(--color-hud-line)" />
      <g style={turn(rose)}>
        {TICKS.map((a) => (
          <line
            key={a}
            y1="-89.5"
            y2={a % 30 === 0 ? -79 : -84}
            stroke={a % 30 === 0 ? 'var(--color-hud-muted)' : 'var(--color-hud-line)'}
            strokeWidth="1.6"
            transform={`rotate(${a})`}
          />
        ))}
        {LETTERS.map(({ point, at }) => (
          <text
            key={point}
            y="-73.5"
            textAnchor="middle"
            fontSize="17"
            fontWeight="700"
            fill="var(--color-hud-text)"
            transform={`rotate(${at})`}
          >
            {t(`compass.${point}`)}
          </text>
        ))}
      </g>
      {/* Straight ahead. */}
      {heading !== null && (
        <path
          d="M0 -90.5 8.5 -103.5H-8.5Z"
          fill="var(--color-hud-text)"
          stroke="var(--color-hud-bg)"
          strokeWidth="5"
          paintOrder="stroke"
        />
      )}
      {arrow !== null && (
        <path
          d="M0 -67 41 -14H14.5V57H-14.5V-14H-41Z"
          fill="var(--color-hud-text)"
          stroke="var(--color-hud-text)"
          strokeWidth="8"
          strokeLinejoin="round"
          style={turn(arrow)}
        />
      )}
    </svg>
  );
}
