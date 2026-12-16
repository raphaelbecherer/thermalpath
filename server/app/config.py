"""Settings from environment variables (no secrets: the OGN APRS login is read-only)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field


def _float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, default))
    except ValueError:
        return default


def _bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    if v is None:
        return default
    return v.strip().lower() in {"1", "true", "yes", "on"}


DEFAULT_ORIGINS = "https://raphaelbecherer.github.io,http://localhost:5173,http://localhost:4173"


@dataclass(frozen=True)
class Settings:
    #: Connect to the OGN APRS servers (off in tests).
    ogn_enabled: bool = True
    ogn_host: str = "aprs.glidernet.org"
    #: 14580 = filtered port (a range filter is required to get aircraft beacons).
    ogn_port: int = 14580
    #: Range filter centre and radius (km): the region the relay serves.
    filter_lat: float = 47.8
    filter_lon: float = 13.6
    filter_radius_km: float = 250.0
    #: Read-only APRS login: callsign and passcode -1 (OGN does not accept uploads with it).
    callsign: str = "TPRELAY"
    software: str = "thermalpath-relay 0.1"
    #: OGN device database: devices registered as "not tracked" are never relayed.
    ddb_enabled: bool = True
    ddb_url: str = "https://ddb.glidernet.org/download/?j=1"
    ddb_refresh_s: float = 6 * 3600
    #: WebSocket: snapshot interval, radius limits, max clients, allowed browser origins.
    push_interval_s: float = 5.0
    max_radius_km: float = 100.0
    default_radius_km: float = 30.0
    max_clients: int = 200
    allowed_origins: tuple[str, ...] = field(
        default_factory=lambda: tuple(DEFAULT_ORIGINS.split(","))
    )

    @staticmethod
    def from_env() -> Settings:
        origins = os.environ.get("ALLOWED_ORIGINS", DEFAULT_ORIGINS)
        return Settings(
            ogn_enabled=_bool("OGN_ENABLED", True),
            ogn_host=os.environ.get("OGN_HOST", "aprs.glidernet.org"),
            ogn_port=int(_float("OGN_PORT", 14580)),
            filter_lat=_float("OGN_FILTER_LAT", 47.8),
            filter_lon=_float("OGN_FILTER_LON", 13.6),
            filter_radius_km=_float("OGN_FILTER_RADIUS_KM", 250.0),
            ddb_enabled=_bool("DDB_ENABLED", True),
            push_interval_s=_float("PUSH_INTERVAL_S", 5.0),
            max_radius_km=_float("MAX_RADIUS_KM", 100.0),
            max_clients=int(_float("MAX_CLIENTS", 200)),
            allowed_origins=tuple(o.strip() for o in origins.split(",") if o.strip()),
        )
