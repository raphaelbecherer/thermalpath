import json
import time
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.config import Settings
from app.main import create_app
from app.tracker import Tracker

from .aprs_synth import circling

LAT, LON = 47.8, 13.6


def make_client(**over):
    settings = Settings(ogn_enabled=False, push_interval_s=0.05, **over)
    app = create_app(settings, Tracker(secret=b"k"))
    return app, TestClient(app)


def feed_live(app):
    """Feed beacons as if they had just arrived from OGN (current time)."""
    relay = app.state.relay
    start = datetime.fromtimestamp(time.time() - 62, UTC).replace(microsecond=0)
    for line in circling("AAA001", start, LAT, LON, 1500, climb=2.0, seconds=60):
        relay.handle_line(line)


def test_health():
    app, client = make_client()
    with client:
        feed_live(app)
        h = client.get("/health").json()
    assert h["status"] == "ok"
    assert h["ogn"]["enabled"] is False
    assert h["ogn"]["beacons"] == 31
    assert h["aircraft"] == 1
    assert h["thermals"] == 1
    assert "Open Glider Network" in h["attribution"]


def test_websocket_streams_nearby_aircraft_and_thermals():
    app, client = make_client()
    with client:
        feed_live(app)
        with client.websocket_connect(f"/ws?lat={LAT}&lon={LON}&radius_km=20") as ws:
            snap = json.loads(ws.receive_text())
            assert snap["type"] == "snapshot"
            assert len(snap["aircraft"]) == 1
            assert snap["aircraft"][0]["circling"] is True
            assert len(snap["thermals"]) == 1
            assert snap["thermals"][0]["climb_ms"] == pytest.approx(2.0, abs=0.2)
            assert client.get("/health").json()["clients"] == 1
            # Moving the subscription far away: nothing nearby.
            ws.send_text(json.dumps({"lat": 50.0, "lon": 10.0, "radius_km": 10}))
            for _ in range(20):
                snap = json.loads(ws.receive_text())
                if not snap["aircraft"]:
                    break
            assert snap["aircraft"] == [] and snap["thermals"] == []
        assert client.get("/health").json()["clients"] == 0


@pytest.mark.parametrize(
    "query", ["", "?lat=47.8", "?lat=91&lon=13", "?lat=a&lon=b", "?lat=47&lon=13&radius_km=0"]
)
def test_websocket_rejects_bad_parameters(query):
    _, client = make_client()
    with (
        client,
        pytest.raises(WebSocketDisconnect) as e,
        client.websocket_connect(f"/ws{query}") as ws,
    ):
        ws.receive_text()
    assert e.value.code == 1008


def test_websocket_checks_the_browser_origin():
    _, client = make_client()
    with client:
        with client.websocket_connect(
            f"/ws?lat={LAT}&lon={LON}", headers={"origin": "https://raphaelbecherer.github.io"}
        ) as ws:
            assert json.loads(ws.receive_text())["type"] == "snapshot"
        with (
            pytest.raises(WebSocketDisconnect) as e,
            client.websocket_connect(
                f"/ws?lat={LAT}&lon={LON}", headers={"origin": "https://evil.example"}
            ) as ws,
        ):
            ws.receive_text()
        assert e.value.code == 1008


def test_websocket_client_limit_and_radius_cap():
    app, client = make_client(max_clients=1, max_radius_km=50)
    with client:
        feed_live(app)
        with client.websocket_connect(f"/ws?lat={LAT + 0.6}&lon={LON}&radius_km=500") as ws:
            # 0.6° ≈ 67 km away: outside the 50 km cap although 500 km was asked for.
            assert json.loads(ws.receive_text())["aircraft"] == []
            with (
                pytest.raises(WebSocketDisconnect) as e,
                client.websocket_connect(f"/ws?lat={LAT}&lon={LON}") as ws2,
            ):
                ws2.receive_text()
            assert e.value.code == 1013
