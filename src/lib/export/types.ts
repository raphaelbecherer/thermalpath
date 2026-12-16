import type { PlannedRoute } from '../routing/planner';

/** A task point as exported (launch first, goal last). */
export interface ExportPoint {
  name: string;
  lat: number;
  lon: number;
  /** m MSL; rounded on output. */
  altitude: number;
}

export interface ExportInput {
  /** Launch, turnpoints, goal. */
  task: ExportPoint[];
  /** The suggested route and its alternatives, if computed. */
  route?: PlannedRoute | null;
  alternatives?: PlannedRoute[];
  /** Planned take-off time. */
  takeoff: Date;
  /** Shown in the GPX metadata. */
  title?: string;
}
