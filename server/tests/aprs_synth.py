"""Synthetic OGN APRS beacons for tests (OGN is not reachable from the build environment)."""

from __future__ import annotations

import math
from collections.abc import Iterator
from datetime import datetime, timedelta

M_PER_DEG = 111_195.0

PARAGLIDER = 0x1E  # type 7 (paraglider), FLARM address
HANG_GLIDER = 0x1A  # type 6
GLIDER = 0x06  # type 1
POWERED = 0x22  # type 8
STEALTH = 0x80
NO_TRACKING = 0x40


def _coord(v: float, deg_digits: int) -> tuple[str, int]:
    deg = int(abs(v))
    thousandths = round((abs(v) - deg) * 60_000)
    if thousandths >= 60_000:
        deg, thousandths = deg + 1, thousandths - 60_000
    whole = thousandths // 1000
    hundredths = (thousandths % 1000) // 10
    return f"{deg:0{deg_digits}d}{whole:02d}.{hundredths:02d}", thousandths % 10


def beacon(
    address: str,
    flags: int,
    t: datetime,
    lat: float,
    lon: float,
    alt_m: float,
    track: float | None = 0.0,
    speed_kmh: float = 36.0,
    climb_ms: float | None = 0.0,
    receiver: str = "LOWG",
) -> str:
    lat_s, wx = _coord(lat, 2)
    lon_s, wy = _coord(lon, 3)
    ns = "N" if lat >= 0 else "S"
    ew = "E" if lon >= 0 else "W"
    cs = ""
    if track is not None:
        course = round(track) % 360 or 360
        cs = f"{course:03d}/{round(speed_kmh / 1.852):03d}"
    alt = f"{round(alt_m / 0.3048):06d}"
    fpm = "" if climb_ms is None else f" {round(climb_ms * 60 / 0.3048):+d}fpm"
    return (
        f"FLR{address}>OGFLR,qAS,{receiver}:/{t:%H%M%S}h{lat_s}{ns}/{lon_s}{ew}'{cs}/A={alt}"
        f" !W{wx}{wy}! id{flags:02X}{address}{fpm} +0.0rot 10.2dB 0e +1.2kHz gps2x3"
    )


def circling(
    address: str,
    start: datetime,
    lat: float,
    lon: float,
    alt: float,
    *,
    climb: float = 2.0,
    seconds: int = 60,
    every: int = 2,
    radius_m: float = 50.0,
    period_s: float = 24.0,
    flags: int = PARAGLIDER,
) -> Iterator[str]:
    """A pilot circling (to the right) in a thermal, climbing at `climb` m/s."""
    kx = M_PER_DEG * math.cos(math.radians(lat))
    for s in range(0, seconds + 1, every):
        a = 2 * math.pi * s / period_s
        x, y = radius_m * math.sin(a), radius_m * math.cos(a)
        track = (math.degrees(a) + 90) % 360
        yield beacon(
            address,
            flags,
            start + timedelta(seconds=s),
            lat + y / M_PER_DEG,
            lon + x / kx,
            alt + climb * s,
            track=track,
            climb_ms=climb,
        )


def gliding(
    address: str,
    start: datetime,
    lat: float,
    lon: float,
    alt: float,
    *,
    heading: float = 90.0,
    speed_ms: float = 10.0,
    sink: float = 1.2,
    seconds: int = 60,
    every: int = 2,
    flags: int = PARAGLIDER,
) -> Iterator[str]:
    kx = M_PER_DEG * math.cos(math.radians(lat))
    h = math.radians(heading)
    for s in range(0, seconds + 1, every):
        d = speed_ms * s
        yield beacon(
            address,
            flags,
            start + timedelta(seconds=s),
            lat + d * math.cos(h) / M_PER_DEG,
            lon + d * math.sin(h) / kx,
            alt - sink * s,
            track=heading,
            speed_kmh=speed_ms * 3.6,
            climb_ms=-sink,
        )
