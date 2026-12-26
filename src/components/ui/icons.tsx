import type { ReactNode, SVGProps } from 'react';

/**
 * ThermalPath icon set: 24 × 24, 1.75 px round strokes, `currentColor`. Drawn for this app (no
 * icon library). Decorative by default (aria-hidden); pass `title` for a standalone icon.
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number; title?: string };

function make(name: string, body: ReactNode, filled = false) {
  function Icon({ size = 24, title, ...rest }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={filled ? 'currentColor' : 'none'}
        stroke={filled ? 'none' : 'currentColor'}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden={title ? undefined : true}
        role={title ? 'img' : undefined}
        focusable="false"
        className="shrink-0"
        {...rest}
      >
        {title && <title>{title}</title>}
        {body}
      </svg>
    );
  }
  Icon.displayName = `Icon${name}`;
  return Icon;
}

/** Map tab: folded map. */
export const IconMap = make(
  'Map',
  <>
    <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Z" />
    <path d="M9 4v13.5M15 6.5V20" />
  </>,
);
/** Plan tab: route between two points. */
export const IconRoute = make(
  'Route',
  <>
    <circle cx="6" cy="18" r="2.5" />
    <circle cx="18" cy="6" r="2.5" />
    <path d="M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5" />
  </>,
);
/** Learn tab: flight track over a climb profile. */
export const IconChart = make(
  'Chart',
  <>
    <path d="M3 20h18" />
    <path d="m4 16 4-5 3 3 4-7 5 6" />
  </>,
);
/** Fly tab: paraglider canopy with pilot. */
export const IconGlider = make(
  'Glider',
  <>
    <path d="M3 9c2.5-3 5.7-4.5 9-4.5S18.5 6 21 9" />
    <path d="M3 9c3-1.2 6-1.8 9-1.8s6 .6 9 1.8" />
    <path d="M5 8.5 11 17M19 8.5 13 17M12 7.3V17" />
    <circle cx="12" cy="18.5" r="1.6" />
  </>,
);
export const IconLayers = make(
  'Layers',
  <>
    <path d="m12 3 9 5-9 5-9-5 9-5Z" />
    <path d="m3 12.5 9 5 9-5" />
    <path d="m3 16.5 9 5 9-5" />
  </>,
);
/** 3D terrain: mountain. */
export const IconMountain = make(
  'Mountain',
  <>
    <path d="m2 20 7-12 4 6.5 2.5-4L22 20H2Z" />
    <path d="m7 11.5 2 1.5 2-1.5" />
  </>,
);
export const IconPin = make(
  'Pin',
  <>
    <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </>,
);
export const IconInfo = make(
  'Info',
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5M12 7.5v.01" />
  </>,
);
export const IconClose = make('Close', <path d="M6 6l12 12M18 6 6 18" />);
export const IconChevronDown = make('ChevronDown', <path d="m6 9 6 6 6-6" />);
export const IconChevronUp = make('ChevronUp', <path d="m6 15 6-6 6 6" />);
export const IconChevronRight = make('ChevronRight', <path d="m9 6 6 6-6 6" />);
export const IconBack = make('Back', <path d="M19 12H5m6-6-6 6 6 6" />);
export const IconWarning = make(
  'Warning',
  <>
    <path d="M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    <path d="M12 9.5v4.5M12 17.2v.01" />
  </>,
);
export const IconShield = make(
  'Shield',
  <>
    <path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.5 4.4-1.3 7.5-4.9 7.5-9.5V6L12 3Z" />
    <path d="M12 8.5v4M12 15.8v.01" />
  </>,
);
export const IconSun = make(
  'Sun',
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </>,
);
export const IconMoon = make(
  'Moon',
  <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />,
);
export const IconOffline = make(
  'Offline',
  <>
    <path d="M2 8.5a15 15 0 0 1 4.5-2.8M10 4.6a15 15 0 0 1 12 3.9" />
    <path d="M5 12a10 10 0 0 1 3.5-2M13.5 9.3A10 10 0 0 1 19 12" />
    <path d="M8.5 15.5a5 5 0 0 1 7 0" />
    <path d="M12 19.5v.01M3 3l18 18" />
  </>,
);
export const IconDownload = make(
  'Download',
  <>
    <path d="M12 4v11m-5-5 5 5 5-5" />
    <path d="M4 19.5h16" />
  </>,
);
export const IconUpload = make(
  'Upload',
  <>
    <path d="M12 16V5m-5 5 5-5 5 5" />
    <path d="M4 19.5h16" />
  </>,
);
export const IconSearch = make(
  'Search',
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </>,
);
export const IconCheck = make('Check', <path d="m5 12.5 4.5 4.5L19 7.5" />);
export const IconRefresh = make(
  'Refresh',
  <>
    <path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" />
    <path d="M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16" />
    <path d="M20 20v-4h-4" />
  </>,
);
export const IconInstall = make(
  'Install',
  <>
    <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
    <path d="M12 7.5v7m-3-3 3 3 3-3" />
  </>,
);
export const IconSave = make(
  'Save',
  <>
    <path d="M5 3.5h11l3.5 3.5v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5Z" />
    <path d="M8 3.5v5h7v-5M8 20.5v-6h8v6" />
  </>,
);
export const IconTrash = make(
  'Trash',
  <>
    <path d="M4 6.5h16M9.5 6.5V4h5v2.5M6 6.5l1 14h10l1-14" />
    <path d="M10 10.5v6M14 10.5v6" />
  </>,
);
export const IconThermal = make(
  'Thermal',
  <>
    <path d="M12 21c-3-2.2-3-5 0-7s3-4.8 0-7" />
    <path d="M7 19c-2-1.6-2-3.5 0-5s2-3.4 0-5M17 19c2-1.6 2-3.5 0-5s-2-3.4 0-5" />
    <circle cx="12" cy="4" r="1.5" />
  </>,
);
export const IconWind = make(
  'Wind',
  <>
    <path d="M3 8.5h11a3 3 0 1 0-3-3" />
    <path d="M3 12.5h15a3 3 0 1 1-3 3" />
    <path d="M3 16.5h7" />
  </>,
);
export const IconCloud = make(
  'Cloud',
  <path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.6A4 4 0 0 1 17 18.5H7Z" />,
);
export const IconCeiling = make(
  'Ceiling',
  <>
    <path d="M3 5.5h18" strokeDasharray="2 3" />
    <path d="M12 20V9m-4 4 4-4 4 4" />
  </>,
);
export const IconHotspot = make(
  'Hotspot',
  <>
    <circle cx="12" cy="12" r="2.5" />
    <circle cx="12" cy="12" r="6" opacity=".7" />
    <circle cx="12" cy="12" r="9.5" opacity=".4" />
  </>,
);
export const IconUser = make(
  'User',
  <>
    <circle cx="12" cy="8" r="3.8" />
    <path d="M4.5 20.5c1.3-3.6 4.1-5.5 7.5-5.5s6.2 1.9 7.5 5.5" />
  </>,
);
export const IconAirspace = make(
  'Airspace',
  <>
    <path d="M4 7 12 3l8 4v10l-8 4-8-4V7Z" />
    <path d="m9 10 6 4M15 10l-6 4" />
  </>,
);
export const IconVolume = make(
  'Volume',
  <>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5Z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </>,
);
export const IconVolumeOff = make(
  'VolumeOff',
  <>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5Z" />
    <path d="m16 9.5 5 5M21 9.5l-5 5" />
  </>,
);
export const IconBattery = make(
  'Battery',
  <>
    <rect x="2.5" y="7" width="17" height="10" rx="2" />
    <path d="M22 10.5v3M6 10.5v3" />
  </>,
);
export const IconExpand = make('Expand', <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />);
export const IconStop = make('Stop', <rect x="6" y="6" width="12" height="12" rx="2" />);
export const IconPlay = make('Play', <path d="M7 4.5v15l12-7.5-12-7.5Z" />);
export const IconGps = make(
  'Gps',
  <>
    <circle cx="12" cy="12" r="3" />
    <circle cx="12" cy="12" r="7.5" />
    <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22" />
  </>,
);
export const IconEye = make(
  'Eye',
  <>
    <path d="M2.5 12c1.8-3.6 5.3-6.5 9.5-6.5s7.7 2.9 9.5 6.5c-1.8 3.6-5.3 6.5-9.5 6.5S4.3 15.6 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
  </>,
);
export const IconGlobe = make(
  'Globe',
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.7 3.6 5.7 3.6 9s-1.1 6.3-3.6 9c-2.5-2.7-3.6-5.7-3.6-9S9.5 5.7 12 3Z" />
  </>,
);
export const IconExternal = make(
  'External',
  <>
    <path d="M14 4h6v6M20 4l-9 9" />
    <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </>,
);
export const IconClock = make(
  'Clock',
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </>,
);
export const IconSparkle = make(
  'Sparkle',
  <path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7Z" />,
);

/** Settings: two sliders. */
export const IconSettings = make(
  'Settings',
  <>
    <path d="M4 8h8M17.5 8H20M4 16h2.5M12 16h8" />
    <circle cx="14.75" cy="8" r="2.5" />
    <circle cx="9.25" cy="16" r="2.5" />
  </>,
);
export const IconPlus = make('Plus', <path d="M12 5v14M5 12h14" />);
export const IconMinus = make('Minus', <path d="M5 12h14" />);
/** Position: a navigation arrow (filled while the map follows it). */
export const IconLocate = make('Locate', <path d="M20 4 3.5 11l7 2.5L13 20.5 20 4Z" />);
export const IconLocateOn = make(
  'LocateOn',
  <path d="M21 2.6 2.4 10.4c-.9.4-.8 1.6.1 1.9l6.9 2.4 2.4 6.9c.3.9 1.6 1 1.9.1L21.6 3.2c.2-.5-.2-.8-.6-.6Z" />,
  true,
);
/** Climb: an arrow leaving the ground. */
export const IconClimb = make(
  'Climb',
  <>
    <path d="M12 17V5m-5 5 5-5 5 5" />
    <path d="M5 20.5h14" />
  </>,
);
export const IconFlag = make(
  'Flag',
  <>
    <path d="M6 21V4" />
    <path d="M6 5c4-2 7 2 12 0v8c-5 2-8-2-12 0" />
  </>,
);
export const IconArrowRight = make('ArrowRight', <path d="M5 12h14m-6-6 6 6-6 6" />);
/** Compass needle; the caller turns it to north. */
export function CompassNeedle({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      <path d="M12 2.5 15.6 12H8.4L12 2.5Z" fill="var(--color-danger-strong)" />
      <path d="M12 21.5 8.4 12h7.2L12 21.5Z" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

/** Brand mark: a thermal rising to the sun (matches public/favicon.svg). */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden focusable="false">
      <rect width="64" height="64" rx="16" fill="#0c1a25" />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="15"
        fill="none"
        stroke="#284152"
        strokeWidth="2"
      />
      <path
        d="M32 53c-8-6-8-14 0-18s8-12 0-18"
        fill="none"
        stroke="#f28c28"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <circle cx="32" cy="11.5" r="4.5" fill="#d5ae82" />
    </svg>
  );
}
