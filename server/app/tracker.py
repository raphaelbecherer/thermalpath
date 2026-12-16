"""Recent positions per aircraft, derived climb and circling, and live thermals.

Everything is in memory and short-lived (minutes): the relay keeps no history and no
identities. Aircraft are streamed under an anonymous id that changes every day.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from itertools import pairwise

from .aprs import SOARING_TYPES, Beacon
from .geo import angle_diff, bearing_deg, distance_m


@dataclass(frozen=True)
class TrackerConfig:
    #: Window for the derived climb rate (least squares), s.
    climb_window_s: float = 30.0
    climb_min_span_s: float = 8.0
    #: Window for circling detection, s, and the heading change that counts as circling.
    circle_window_s: float = 40.0
    circle_min_deg: float = 300.0
    #: A thermal needs at least this climb while circling, m/s.
    thermal_min_climb_ms: float = 0.5
    #: Thermal samples within this distance merge into one live thermal, m.
    thermal_merge_m: float = 500.0
    #: Weight of a new sample in the thermal's position and climb (exponential average).
    thermal_ema: float = 0.3
    #: Forget aircraft and thermals after this long without data, s.
    aircraft_ttl_s: float = 300.0
    thermal_ttl_s: float = 900.0
    #: Beacons further than this from the server clock are dropped, s.
    max_future_s: float = 60.0
    max_past_s: float = 300.0
    max_fixes: int = 120


@dataclass
class Fix:
    t: float
    lat: float
    lon: float
    alt: float
    track: float | None
    climb_reported: float | None


@dataclass
class Aircraft:
    address: str
    type: str
    fixes: deque[Fix]
    speed_kmh: float | None = None

    @property
    def last(self) -> Fix:
        return self.fixes[-1]


@dataclass
class LiveThermal:
    lat: float
    lon: float
    climb_ms: float
    top_m: float
    first_seen: float
    last_seen: float
    #: Anonymous pilot id -> last time seen climbing here.
    pilots: dict[str, float] = field(default_factory=dict)


def least_squares_slope(points: list[tuple[float, float]]) -> float | None:
    n = len(points)
    if n < 3:
        return None
    mt = sum(p[0] for p in points) / n
    ma = sum(p[1] for p in points) / n
    den = sum((p[0] - mt) ** 2 for p in points)
    if den == 0:
        return None
    return sum((p[0] - mt) * (p[1] - ma) for p in points) / den


class Tracker:
    def __init__(
        self,
        config: TrackerConfig | None = None,
        *,
        blocked: Callable[[str], bool] | None = None,
        secret: bytes | None = None,
    ) -> None:
        self.cfg = config or TrackerConfig()
        self.aircraft: dict[str, Aircraft] = {}
        self.thermals: list[LiveThermal] = []
        #: Device database check: True for addresses registered as "not tracked".
        self.blocked = blocked or (lambda _address: False)
        self._secret = secret or secrets.token_bytes(32)
        self.beacons = 0
        self.dropped_privacy = 0

    # Identity ---------------------------------------------------------------------------

    def anon_id(self, address: str, t: float) -> str:
        """Anonymous id for an address: keyed hash, rotated every UTC day."""
        day = int(t // 86400)
        msg = f"{day}:{address}".encode()
        return hmac.new(self._secret, msg, hashlib.sha256).hexdigest()[:10]

    # Ingest -----------------------------------------------------------------------------

    def ingest(self, b: Beacon, now: float) -> bool:
        """Add a beacon. Returns False when it was dropped.

        OGN data usage rules: aircraft with the no-tracking or stealth flag, and devices
        registered as not tracked in the OGN device database, are never kept or streamed
        (and anything already kept for them is deleted).
        """
        if b.no_tracking or b.stealth or self.blocked(b.address):
            self.dropped_privacy += 1
            self.aircraft.pop(b.address, None)
            return False
        if b.aircraft_type not in SOARING_TYPES:
            return False
        t = b.time.timestamp()
        if t > now + self.cfg.max_future_s or t < now - self.cfg.max_past_s:
            return False
        a = self.aircraft.get(b.address)
        if a is None:
            a = Aircraft(b.address, b.aircraft_type, deque(maxlen=self.cfg.max_fixes))
            self.aircraft[b.address] = a
        elif t <= a.last.t:
            # Same fix heard by several receivers, or out of order.
            return False
        a.type = b.aircraft_type
        a.speed_kmh = b.speed_kmh
        a.fixes.append(Fix(t, b.lat, b.lon, b.alt_m, b.track_deg, b.climb_ms))
        self.beacons += 1
        self._update_thermals(a)
        return True

    # Derived values ---------------------------------------------------------------------

    def _window(self, a: Aircraft, seconds: float) -> list[Fix]:
        end = a.last.t
        return [f for f in a.fixes if f.t >= end - seconds]

    def climb(self, a: Aircraft) -> float | None:
        """Climb rate from altitude deltas (least squares over the window), m/s.

        Falls back to the climb the tracker reported when there are too few positions.
        """
        w = self._window(a, self.cfg.climb_window_s)
        if len(w) >= 3 and w[-1].t - w[0].t >= self.cfg.climb_min_span_s:
            slope = least_squares_slope([(f.t, f.alt) for f in w])
            if slope is not None:
                return slope
        return a.last.climb_reported

    def turned_deg(self, a: Aircraft) -> float:
        """Signed heading change over the circling window, degrees."""
        w = self._window(a, self.cfg.circle_window_s)
        headings: list[float] = []
        for i, f in enumerate(w):
            if f.track is not None:
                headings.append(f.track)
            elif i > 0 and distance_m(w[i - 1].lat, w[i - 1].lon, f.lat, f.lon) > 10:
                headings.append(bearing_deg(w[i - 1].lat, w[i - 1].lon, f.lat, f.lon))
        return sum(angle_diff(h0, h1) for h0, h1 in pairwise(headings))

    def circling(self, a: Aircraft) -> bool:
        return abs(self.turned_deg(a)) >= self.cfg.circle_min_deg

    def _update_thermals(self, a: Aircraft) -> None:
        climb = self.climb(a)
        if climb is None or climb < self.cfg.thermal_min_climb_ms or not self.circling(a):
            return
        w = self._window(a, self.cfg.circle_window_s)
        lat = sum(f.lat for f in w) / len(w)
        lon = sum(f.lon for f in w) / len(w)
        t = a.last.t
        pilot = self.anon_id(a.address, t)
        best: LiveThermal | None = None
        best_d = self.cfg.thermal_merge_m
        for th in self.thermals:
            if t - th.last_seen > self.cfg.thermal_ttl_s:
                continue
            d = distance_m(th.lat, th.lon, lat, lon)
            if d <= best_d:
                best, best_d = th, d
        if best is None:
            self.thermals.append(
                LiveThermal(lat, lon, climb, a.last.alt, t, t, {pilot: t}),
            )
            return
        k = self.cfg.thermal_ema
        best.lat += k * (lat - best.lat)
        best.lon += k * (lon - best.lon)
        best.climb_ms += k * (climb - best.climb_ms)
        best.top_m = max(best.top_m, a.last.alt)
        best.last_seen = max(best.last_seen, t)
        best.pilots[pilot] = t

    # Housekeeping and output ------------------------------------------------------------

    def prune(self, now: float) -> None:
        cfg = self.cfg
        for addr in [k for k, a in self.aircraft.items() if now - a.last.t > cfg.aircraft_ttl_s]:
            del self.aircraft[addr]
        self.thermals = [th for th in self.thermals if now - th.last_seen <= cfg.thermal_ttl_s]

    def snapshot(self, lat: float, lon: float, radius_km: float, now: float) -> dict:
        """Aircraft and live thermals within radius_km of (lat, lon), as sent to clients."""
        r = radius_km * 1000
        aircraft = []
        for a in self.aircraft.values():
            f = a.last
            age = now - f.t
            if age > self.cfg.aircraft_ttl_s or distance_m(lat, lon, f.lat, f.lon) > r:
                continue
            climb = self.climb(a)
            aircraft.append(
                {
                    "id": self.anon_id(a.address, now),
                    "lat": round(f.lat, 5),
                    "lon": round(f.lon, 5),
                    "alt_m": round(f.alt),
                    "climb_ms": None if climb is None else round(climb, 1),
                    "circling": self.circling(a),
                    "track_deg": None if f.track is None else round(f.track),
                    "speed_kmh": None if a.speed_kmh is None else round(a.speed_kmh),
                    "age_s": round(max(0.0, age)),
                    "type": a.type,
                }
            )
        thermals = []
        for th in self.thermals:
            age = now - th.last_seen
            if age > self.cfg.thermal_ttl_s or distance_m(lat, lon, th.lat, th.lon) > r:
                continue
            recent = sum(1 for seen in th.pilots.values() if now - seen <= self.cfg.aircraft_ttl_s)
            thermals.append(
                {
                    "lat": round(th.lat, 5),
                    "lon": round(th.lon, 5),
                    "climb_ms": round(th.climb_ms, 1),
                    "top_m": round(th.top_m),
                    "age_s": round(max(0.0, age)),
                    "pilots": max(1, recent),
                }
            )
        return {
            "type": "snapshot",
            "time": round(now * 1000),
            "aircraft": aircraft,
            "thermals": thermals,
        }
