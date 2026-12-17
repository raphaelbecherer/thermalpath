# ThermalPath design system

The look of the app is defined once, as tokens in [`src/index.css`](../src/index.css) (Tailwind v4
`@theme static`), and applied through a handful of component classes. This document explains the
choices; the CSS is the source of truth.

Brand imagery and its palette are described in [BRAND.md](BRAND.md).

## Principles

1. **Readable outdoors.** Pilots use the app at launch in bright light and in the air with gloves.
   Dark is the default (calm, battery-friendly on OLED, and the map stays the brightest thing on
   screen); a light **sunlight theme** is one tap away on the Map and Plan screens. Fly mode is
   always dark with maximum contrast.
2. **Safety is never decoration.** The disclaimer strip is always visible and has no close button.
   Weather-risk and airspace warnings are alerts with an icon and a coloured edge, never folded,
   never behind a toggle (the legend can fold on phones; the airspace notice and warnings cannot).
3. **The map is the product.** Panels float above it, the controls are compact, and on phones the
   bottom sheet stays short (legends fold) so the map keeps most of the screen.
4. **One accent.** Wing orange marks the primary action and the active state; everything else is
   navy and slate from the illustrations. Colour is never the only signal: states also change
   text, icons or `aria-pressed`.

## Tokens

### Colour roles

| Role                                      | Dark (default)                                           | Sunlight                     | Use                                                 |
| ----------------------------------------- | -------------------------------------------------------- | ---------------------------- | --------------------------------------------------- |
| `bg`                                      | `#0c1a25`                                                | `#f3f0ea`                    | App background (night navy)                         |
| `surface`                                 | `#12222f`                                                | `#fdfcfa`                    | Panels, sheets, dialogs                             |
| `raised` / `raised-2`                     | `#1a2f40` / `#233c4f`                                    | `#efeae2` / `#e2dbcf`        | Cards, fields, chips / hover, tracks                |
| `border` / `border-strong`                | `#2a4356` / `#4f7488`                                    | `#d3cabb` / `#8e8270`        | Hairlines / control outlines (3:1)                  |
| `text` / `muted` / `subtle`               | `#eef3f4` / `#b1c0c4` / `#93a6ac`                        | navy / `#34495a` / `#4d6170` | Body / secondary / captions                         |
| `accent` / `on-accent`                    | `#f28c28` / navy                                         | `#cf6d0b` / navy             | Primary buttons, active tab, pressed chips          |
| `accent-text`                             | `#f7a755`                                                | `#9a4a05`                    | Orange used as text or icon                         |
| `success` · `caution` · `danger` · `info` | `#5ccf95` · `#f2c14e` · `#ff7a70` · `#74c0e6`            | darker variants              | Glide margin, ratings, alerts                       |
| `*-bg`                                    | tinted                                                   | tinted                       | Alert backgrounds                                   |
| `route` / `route-bg`                      | `#22d3ee`                                                | `#0b6477`                    | Planned route: the same cyan as the line on the map |
| `hud-*`                                   | black, `#0d1720`, white, `#3fd17f`, `#ffc53d`, `#d32f24` | —                            | Fly HUD only                                        |
| `focus`                                   | `#ffd59e`                                                | navy                         | Focus ring                                          |

The raw brand palette (`navy-950`, `slate-blue-*`, `mist-*`, `wing-*`, `amber-sand`) is also
available, but components use the roles above. Tailwind's default colour palette is switched off
(`--color-*: initial`), so a stray `bg-slate-800` does nothing and is easy to spot.

The **heatmap palette is unchanged**: transparent → yellow → orange → red, with hatching for low
confidence. Legend bars sit on a light, map-like base so they look like the map.

### Contrast

`npm run contrast` prints every foreground/background pair in all three themes;
[`tests/unit/contrast.test.ts`](../tests/unit/contrast.test.ts) fails the build if one drops below
WCAG AA: 4.5:1 for text, 3:1 for control outlines and focus rings, 7:1 for the main HUD values.
Score badges pick navy or white per score colour (`badgeTextColor` in `src/lib/scoring/badge.ts`);
their numbers are 20 px+ extra-bold (WCAG large text) and stay at 4:1 or more on every colour.

Decision: the light theme uses a deeper orange (`#cf6d0b`) so filled buttons and pressed chips
still reach 3:1 against the light surfaces; the dark theme keeps the canopy orange `#f28c28`.

### Type

- **Inter** (variable, SIL OFL 1.1), self-hosted from `src/assets/fonts/`: the Latin subset
  (48 kB) is precached with the app shell; Latin Extended (85 kB, only for characters outside
  Latin-1) loads on demand. No Google Fonts or other CDN. Falls back to the system UI font.
- Numbers use **tabular figures** (`tabular-nums`; `output`, `td`, `dd` and `time` by default)
  so times, scores and HUD values don't jitter.
- Scale: Tailwind's defaults plus `text-2xs` (11 px) for chart axes and captions. 12 px is the
  smallest running text; the HUD uses 48 px values and 18–24 px labels.
- Small uppercase section labels use the `.eyebrow` class.

### Spacing, radii, elevation

- 4 px grid (Tailwind spacing). Panels use 16 px padding, 24 px between sections.
- Radii: `rounded-control` 12 px (buttons, fields, chips), `rounded-card` 16 px (cards,
  floating panels), `rounded-sheet` 24 px (bottom sheets, dialogs).
- Shadows: `shadow-float` (controls and cards over the map), `shadow-sheet` (bottom sheets),
  `shadow-modal` (dialogs). No backdrop blur over the map: it costs a lot on phones and causes
  compositing glitches over the WebGL canvas.

### Motion

- `ease-standard` (`cubic-bezier(0.2, 0.8, 0.2, 1)`), 150–240 ms. Sheets slide in 16 px and
  fade; dialogs fade; buttons press to 98 %.
- `prefers-reduced-motion: reduce` turns all CSS transitions and animations off (MapLibre's own
  camera animations follow the same setting), and every animation class is `motion-safe:`.

## Components

Defined in `src/index.css` (`@layer components`) and `src/components/ui/`:

| Class / component                                                                                          | What it is                                                                                            |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `.btn` + `-primary`, `-secondary`, `-ghost`, `-danger`, `-danger-outline`; `-icon`, `-sm`, `-lg`, `-block` | Buttons. Always ≥ 48 px high (`-sm` is 44 px, used only next to a larger target); `-icon` is 48 × 48. |
| `.map-btn`                                                                                                 | Floating control over the map (opaque glass), pressed/expanded = accent                               |
| `.chip`, `.segmented` + `.seg`                                                                             | Toggles and one-of-n choices; state comes from `aria-pressed`                                         |
| `.field`, `.field-label`                                                                                   | Inputs and selects (custom chevron)                                                                   |
| `.card`, `.panel`                                                                                          | Raised card, panel surface                                                                            |
| `.alert` + `-danger`, `-caution`, `-info`, `-success`                                                      | Notices with an icon and a 4 px coloured edge                                                         |
| `.skeleton`                                                                                                | Shimmering placeholder (lists, panels)                                                                |
| `.range`                                                                                                   | Time slider: 8 px track with filled part, 36 px thumb                                                 |
| `PanelShell`                                                                                               | Plan and Learn: bottom sheet on phones, side panel from `md`; pinned notices stay visible when folded |
| `icons.tsx`                                                                                                | 24 px, 2 px stroke icon set drawn for ThermalPath (no icon library), plus the brand mark              |
| `useDialog`                                                                                                | Escape closes, focus moves in and back, Tab stays inside                                              |

## Layout

- **Phones (360–430 px) first.** Disclaimer strip on top, map, bottom tab bar with icons and
  labels. Map tab: "Launch sites" top left, a control column top right (Layers, 3D terrain,
  sunlight theme, About; MapLibre's compass and locate below it; zoom buttons are hidden on phones
  in favour of pinch zoom), and a short bottom sheet with day, time and (foldable) legends.
  The layer sheet and the info card slide over the bottom sheet. Plan and Learn are bottom
  sheets up to 62 % of the height that fold to their header; the launch-site panel is full screen.
- **Tablets (`md`, 768 px+).** Plan, Learn and the site panel become a 416 px side panel on the
  left; the forecast panel and info card float as cards; the layer sheet is a popover next to
  the control column. Map fits leave room for the panel.
- **Desktop (`lg`, 1024 px+).** The tab bar becomes a left navigation rail with the brand mark.
- Safe-area insets are respected (notch, home indicator) for the installed app.

## Screens

- **Welcome** (first run, once; re-open from About): hero illustration, three value points,
  safety line, Start.
- **About**: pilot illustration header, language and theme switches, "Show welcome screen",
  data sources and licences.
- **Fly**: disclaimer with the pilot illustration (acknowledge once per session), start screen,
  HUD on pure black: arrow, distance and bearing, expected climb, glide margin as a full-width
  green/amber/red block with a word (not colour alone), altitude, vario, radar, 64 px controls.
- **Empty states**: Learn (pilot illustration + upload), saved plans, site search.
- **Loading**: map placeholder in the brand night sky, panel and list skeletons.

## Accessibility checklist

- Touch targets ≥ 48 px (`.btn`, `.map-btn`, `.seg` 44 px inside a 52 px segmented control,
  HUD controls 64–80 px).
- Visible focus ring on every focusable element (`:focus-visible`, 3 px, 3:1 against the bg).
- Icon-only buttons have `aria-label`s (and `title` tooltips); decorative icons are
  `aria-hidden`.
- Dialogs: `role="dialog"`, `aria-modal`, labelled by their heading, Escape to close.
- Toggle state via `aria-pressed` / `aria-expanded`, never colour alone.
- `<html lang>` follows the chosen language; German strings are tested on phone widths.

## Images and offline

Brand illustrations live in `public/brand/` and are **not precached**: the service worker caches
them on first use (`tp-media`, cache first), together with font subsets other than Latin. The
precache stays the app shell (code, CSS, icons, sites, Latin font): about 2.4 MB, of which
MapLibre is most.

## Decisions made without the owner

- Dark default, sunlight theme as an option (also in About); Fly always dark.
- Inter as the UI font; own icon set instead of a library (small, consistent, no dependency).
- Layer toggles moved from the bottom panel into a layer sheet; legends fold on phones.
- About and the welcome screen are lazily loaded (not needed for the first map paint).
- The welcome screen shows once per browser (`localStorage`), not per version.
