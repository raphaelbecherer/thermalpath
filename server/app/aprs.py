"""Parser for OGN APRS aircraft position beacons.

A beacon looks like this (one line, fields after the altitude are the OGN comment):

    FLRDDA5BA>APRS,qAS,LFMX:/160829h4415.41N/00600.03E'342/049/A=005524 !W52! id0ADDA5BA
    -454fpm -1.1rot 8.8dB 0e +51.2kHz gps4x5

- ``/HHMMSSh``: UTC time of day; ``DDMM.mm`` latitude / ``DDDMM.mm`` longitude, refined by
  the ``!Wxy!`` precision extension (third decimal of the minutes).
- ``CCC/SSS``: course (degrees) and ground speed (knots); ``/A=``: altitude in feet.
- ``idXXYYYYYY``: XX = flags (bit 7 stealth, bit 6 no-tracking, bits 2-5 aircraft type,
  bits 0-1 address type), YYYYYY = device address.
- ``fpm``: climb rate in feet per minute; ``rot``: turn rate in standard turns (3 deg/s).

Receiver status lines, server comments (``#``) and anything malformed are ignored (None).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

FEET = 0.3048
KNOTS_KMH = 1.852

AIRCRAFT_TYPES = {
    0: "unknown",
    1: "glider",
    2: "tow_plane",
    3: "helicopter",
    4: "skydiver",
    5: "drop_plane",
    6: "hang_glider",
    7: "paraglider",
    8: "powered",
    9: "jet",
    10: "ufo",
    11: "balloon",
    12: "airship",
    13: "uav",
    14: "ground",
    15: "obstacle",
}

#: Aircraft that fly in thermals: the only ones the relay uses and streams.
SOARING_TYPES = frozenset({"glider", "hang_glider", "paraglider"})

_POSITION = re.compile(
    r"^(?P<callsign>[A-Za-z0-9-]{1,12})>(?P<dest>[A-Za-z0-9-]+)(?:,(?P<path>[^:]*))?:"
    r"[/@](?P<time>\d{6})h"
    r"(?P<lat>\d{4}\.\d{2})(?P<ns>[NS])(?P<symtab>.)"
    r"(?P<lon>\d{5}\.\d{2})(?P<ew>[EW])(?P<sym>.)"
    r"(?:(?P<course>\d{3})/(?P<speed>\d{3}))?"
    r"/A=(?P<alt>-?\d{5,6})"
    r"(?P<comment>.*)$"
)
_PRECISION = re.compile(r"!W(\d)(\d)!")
_ID = re.compile(r"\bid([0-9A-Fa-f]{2})([0-9A-Fa-f]{6})\b")
_CLIMB = re.compile(r"(?<!\S)([+-]\d+)fpm\b")
_TURN = re.compile(r"(?<!\S)([+-]\d+(?:\.\d+)?)rot\b")

#: Receiver / station symbols (symbol table + code) that are never aircraft.
_STATION_SYMBOLS = {("I", "&"), ("/", "&"), ("/", "_"), ("\\", "_"), ("/", "-")}


@dataclass(frozen=True)
class Beacon:
    #: Device address (hex), unique per tracker; never streamed to clients as is.
    address: str
    address_type: int
    aircraft_type: str
    stealth: bool
    no_tracking: bool
    #: Fix time (UTC).
    time: datetime
    lat: float
    lon: float
    alt_m: float
    track_deg: float | None
    speed_kmh: float | None
    #: Climb reported by the tracker (m/s), if any.
    climb_ms: float | None
    #: Turn rate reported by the tracker (deg/s), if any.
    turn_dps: float | None


def _coord(value: str, deg_digits: int, hemi: str, extra: int) -> float:
    deg = int(value[:deg_digits])
    minutes = float(value[deg_digits:]) + extra / 1000.0
    v = deg + minutes / 60.0
    return -v if hemi in "SW" else v


def beacon_time(hhmmss: str, now: datetime) -> datetime:
    """The UTC time of day closest to ``now`` (beacons carry no date)."""
    h, m, s = int(hhmmss[0:2]), int(hhmmss[2:4]), int(hhmmss[4:6])
    if h > 23 or m > 59 or s > 59:
        raise ValueError(hhmmss)
    base = now.replace(hour=h, minute=m, second=s, microsecond=0)
    candidates = (base - timedelta(days=1), base, base + timedelta(days=1))
    return min(candidates, key=lambda t: abs((t - now).total_seconds()))


def parse_beacon(line: str, now: datetime | None = None) -> Beacon | None:
    """Parse one APRS line into an aircraft beacon, or None if it is not one we can use.

    Beacons without an OGN ``id`` field are dropped: without it the privacy flags
    (stealth, no-tracking) cannot be checked.
    """
    line = line.strip()
    if not line or line.startswith("#"):
        return None
    m = _POSITION.match(line)
    if not m:
        return None
    if (m["symtab"], m["sym"]) in _STATION_SYMBOLS:
        return None
    comment = m["comment"]
    ident = _ID.search(comment)
    if not ident:
        return None
    flags = int(ident[1], 16)
    now = now or datetime.now(UTC)
    try:
        t = beacon_time(m["time"], now)
    except ValueError:
        return None
    prec = _PRECISION.search(comment)
    dlat, dlon = (int(prec[1]), int(prec[2])) if prec else (0, 0)
    lat = _coord(m["lat"], 2, m["ns"], dlat)
    lon = _coord(m["lon"], 3, m["ew"], dlon)
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    course = int(m["course"]) if m["course"] else None
    speed = int(m["speed"]) if m["speed"] else None
    climb = _CLIMB.search(comment)
    turn = _TURN.search(comment)
    return Beacon(
        address=ident[2].upper(),
        address_type=flags & 0x03,
        aircraft_type=AIRCRAFT_TYPES[(flags >> 2) & 0x0F],
        stealth=bool(flags & 0x80),
        no_tracking=bool(flags & 0x40),
        time=t,
        lat=lat,
        lon=lon,
        alt_m=int(m["alt"]) * FEET,
        # 000 course with 000 speed means "unknown" in APRS; 360 is north.
        track_deg=(course % 360) if course is not None and (course or speed) else None,
        speed_kmh=speed * KNOTS_KMH if speed is not None else None,
        climb_ms=int(climb[1]) * FEET / 60 if climb else None,
        turn_dps=float(turn[1]) * 3.0 if turn else None,
    )
