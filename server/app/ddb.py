"""OGN device database (DDB): devices whose owners opted out of tracking.

The DDB lists registered devices with ``tracked`` and ``identified`` flags. Devices with
``tracked == "N"`` must not be shown at all; ``identified == "N"`` means no registration or
name may be shown, which the relay never shows anyway (anonymous ids only).
"""

from __future__ import annotations

import json
import urllib.request


def parse_ddb(text: str) -> set[str]:
    """Addresses (upper-case hex) of devices registered as not tracked."""
    data = json.loads(text)
    blocked: set[str] = set()
    for d in data.get("devices", []) if isinstance(data, dict) else []:
        if not isinstance(d, dict):
            continue
        dev = str(d.get("device_id", "")).strip().upper()
        if dev and str(d.get("tracked", "Y")).strip().upper() == "N":
            blocked.add(dev)
    return blocked


def fetch_ddb(url: str, timeout: float = 30.0) -> set[str]:
    req = urllib.request.Request(url, headers={"User-Agent": "thermalpath-relay"})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return parse_ddb(res.read().decode("utf-8", errors="replace"))
