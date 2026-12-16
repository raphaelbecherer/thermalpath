"""Read-only client for the OGN APRS servers (aprs.glidernet.org:14580)."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable

from .config import Settings

log = logging.getLogger("thermalpath.ogn")

KEEPALIVE_S = 240
BACKOFF_S = (2, 5, 15, 30, 60)


def login_line(s: Settings) -> str:
    """APRS-IS login with passcode -1 (read-only) and a range filter around the region."""
    return (
        f"user {s.callsign} pass -1 vers {s.software} "
        f"filter r/{s.filter_lat:.4f}/{s.filter_lon:.4f}/{s.filter_radius_km:.0f}\r\n"
    )


class OgnClient:
    def __init__(self, settings: Settings, on_line: Callable[[str], None]) -> None:
        self.settings = settings
        self.on_line = on_line
        self.connected = False
        self.last_line_at: float | None = None
        self.lines = 0

    async def run(self) -> None:
        """Connect, log in and feed every line to on_line; reconnect with backoff forever."""
        attempt = 0
        while True:
            try:
                await self._session()
                attempt = 0
            except asyncio.CancelledError:
                raise
            except Exception as e:  # network errors, server closing the connection
                log.warning("OGN connection failed: %s", e)
            self.connected = False
            delay = BACKOFF_S[min(attempt, len(BACKOFF_S) - 1)]
            attempt += 1
            await asyncio.sleep(delay)

    async def _session(self) -> None:
        s = self.settings
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(s.ogn_host, s.ogn_port), timeout=30
        )
        try:
            writer.write(login_line(s).encode())
            await writer.drain()
            self.connected = True
            log.info("connected to %s:%s", s.ogn_host, s.ogn_port)
            keepalive = asyncio.create_task(self._keepalive(writer))
            try:
                while True:
                    raw = await asyncio.wait_for(reader.readline(), timeout=KEEPALIVE_S * 2)
                    if not raw:
                        raise ConnectionError("server closed the connection")
                    self.last_line_at = time.time()
                    self.lines += 1
                    try:
                        self.on_line(raw.decode("utf-8", errors="replace"))
                    except Exception:  # a bad line must never stop the feed
                        log.exception("failed to handle line")
            finally:
                keepalive.cancel()
        finally:
            writer.close()

    async def _keepalive(self, writer: asyncio.StreamWriter) -> None:
        while True:
            await asyncio.sleep(KEEPALIVE_S)
            writer.write(b"#keepalive\r\n")
            await writer.drain()
