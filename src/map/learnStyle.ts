/** Learn-mode map layer ids and track colours (shared with the panel legend and E2E). */

export const LEARN_SOURCES = {
  track: 'learn-track',
  thermals: 'learn-thermals',
  missed: 'learn-missed',
  route: 'learn-route',
};
export const LEARN_LAYERS = {
  trackCasing: 'learn-track-casing',
  track: 'learn-track-line',
  route: 'learn-route-line',
  missed: 'learn-missed-dots',
  missedLabels: 'learn-missed-labels',
  thermals: 'learn-thermal-dots',
  thermalLabels: 'learn-thermal-labels',
};

/** Climb-rate colours of the track (m/s), shared with the legend. */
export const CLIMB_COLORS: Array<[number, string]> = [
  [-3, '#1e3a8a'],
  [-1.5, '#3b82f6'],
  [-0.5, '#94a3b8'],
  [0.5, '#facc15'],
  [1.5, '#f28c28'],
  [3, '#dc2626'],
];
