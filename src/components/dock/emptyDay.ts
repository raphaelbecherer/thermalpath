import { HOURS } from '../../store/forecastStore';

/** The hours of a day without a forecast yet: the curve's axis with nothing on it. */
export const EMPTY_DAY = HOURS.map((hour) => ({ hour, score: NaN }));
