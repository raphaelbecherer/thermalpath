"""FastAPI app: /health and the /ws WebSocket with nearby aircraft and live thermals."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import math
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from .aprs import parse_beacon
from .config import Settings
from .ddb import fetch_ddb
from .ogn_client import OgnClient
from .tracker import Tracker

log = logging.getLogger("thermalpath.relay")

ATTRIBUTION = "Aircraft data: Open Glider Network (OGN), https://www.glidernet.org"


class Relay:
    """Shared state: the tracker, the OGN client and the device database."""

    def __init__(self, settings: Settings, tracker: Tracker | None = None) -> None:
        self.settings = settings
        self.blocked: set[str] = set()
        self.ddb_loaded_at: float | None = None
        self.tracker = tracker or Tracker(blocked=lambda a: a in self.blocked)
        self.client = OgnClient(settings, self.handle_line)
        self.clients = 0
        self.started = time.time()

    def handle_line(self, line: str) -> None:
        b = parse_beacon(line, datetime.now(UTC))
        if b is not None:
            self.tracker.ingest(b, time.time())

    async def refresh_ddb(self) -> None:
        while True:
            try:
                self.blocked = await asyncio.to_thread(fetch_ddb, self.settings.ddb_url)
                self.ddb_loaded_at = time.time()
                for addr in list(self.tracker.aircraft):
                    if addr in self.blocked:
                        del self.tracker.aircraft[addr]
                log.info("DDB: %d devices not tracked", len(self.blocked))
            except Exception as e:
                log.warning("DDB download failed: %s", e)
            await asyncio.sleep(self.settings.ddb_refresh_s)

    async def prune(self) -> None:
        while True:
            await asyncio.sleep(30)
            self.tracker.prune(time.time())


def _num(v: str | None, lo: float, hi: float) -> float | None:
    try:
        x = float(v) if v is not None else math.nan
    except ValueError:
        return None
    return x if lo <= x <= hi else None


def create_app(settings: Settings | None = None, tracker: Tracker | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    relay = Relay(settings, tracker)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        tasks: list[asyncio.Task[None]] = [asyncio.create_task(relay.prune())]
        if settings.ogn_enabled:
            tasks.append(asyncio.create_task(relay.client.run()))
            if settings.ddb_enabled:
                tasks.append(asyncio.create_task(relay.refresh_ddb()))
        try:
            yield
        finally:
            for t in tasks:
                t.cancel()
            for t in tasks:
                with contextlib.suppress(asyncio.CancelledError):
                    await t

    app = FastAPI(title="ThermalPath OGN relay", version="0.1.0", lifespan=lifespan)
    app.state.relay = relay

    @app.get("/")
    def root() -> dict:
        return {
            "service": "thermalpath-relay",
            "websocket": "/ws?lat=..&lon=..&radius_km=..",
            "attribution": ATTRIBUTION,
        }

    @app.get("/health")
    def health() -> dict:
        now = time.time()
        c = relay.client
        return {
            "status": "ok",
            "uptime_s": round(now - relay.started),
            "ogn": {
                "enabled": settings.ogn_enabled,
                "connected": c.connected,
                "last_line_s_ago": None if c.last_line_at is None else round(now - c.last_line_at),
                "beacons": relay.tracker.beacons,
                "dropped_privacy": relay.tracker.dropped_privacy,
            },
            "ddb": {
                "enabled": settings.ddb_enabled,
                "loaded": relay.ddb_loaded_at is not None,
                "not_tracked": len(relay.blocked),
            },
            "aircraft": len(relay.tracker.aircraft),
            "thermals": len(relay.tracker.thermals),
            "clients": relay.clients,
            "attribution": ATTRIBUTION,
        }

    @app.websocket("/ws")
    async def ws(socket: WebSocket) -> None:
        origin = socket.headers.get("origin")
        if origin and origin not in settings.allowed_origins:
            await socket.close(code=1008, reason="origin not allowed")
            return
        q = socket.query_params
        lat = _num(q.get("lat"), -90, 90)
        lon = _num(q.get("lon"), -180, 180)
        radius = _num(q.get("radius_km", str(settings.default_radius_km)), 0.1, 10_000)
        if lat is None or lon is None or radius is None:
            await socket.close(code=1008, reason="lat, lon and radius_km required")
            return
        if relay.clients >= settings.max_clients:
            await socket.close(code=1013, reason="too many clients")
            return
        await socket.accept()
        relay.clients += 1
        sub = {"lat": lat, "lon": lon, "radius": min(radius, settings.max_radius_km)}

        async def reader() -> None:
            # Optional: {"lat": .., "lon": .., "radius_km": ..} moves the subscription.
            while True:
                msg = await socket.receive_text()
                with contextlib.suppress(ValueError, TypeError, AttributeError):
                    m = json.loads(msg)
                    nl = _num(str(m.get("lat")), -90, 90)
                    no = _num(str(m.get("lon")), -180, 180)
                    if nl is not None and no is not None:
                        sub["lat"], sub["lon"] = nl, no
                    nr = _num(str(m.get("radius_km", sub["radius"])), 0.1, 10_000)
                    if nr is not None:
                        sub["radius"] = min(nr, settings.max_radius_km)

        task = asyncio.create_task(reader())
        try:
            while not task.done():
                snap = relay.tracker.snapshot(sub["lat"], sub["lon"], sub["radius"], time.time())
                await socket.send_text(json.dumps(snap, separators=(",", ":")))
                await asyncio.wait({task}, timeout=settings.push_interval_s)
        except (WebSocketDisconnect, RuntimeError):
            pass
        finally:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, WebSocketDisconnect, RuntimeError):
                await task
            relay.clients -= 1

    return app


app = create_app()
