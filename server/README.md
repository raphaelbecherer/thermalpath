# ThermalPath OGN relay

A small FastAPI service for ThermalPath's Fly mode. It reads the
[Open Glider Network](https://www.glidernet.org) (OGN) APRS feed, keeps the last minutes of
positions per aircraft, derives climb rate and circling, detects live thermals (pilots circling
and climbing), and streams what is near a pilot over a WebSocket.

**Status:** built and tested, **not deployed** (no hosting account yet). Without a deployed
relay the app shows "Live pilot data not configured" and works as before.

## API

- `GET /health`: status, OGN connection, counts (aircraft, thermals, clients), DDB state.
- `GET /`: service info and the OGN attribution.
- `WS /ws?lat=47.8&lon=13.6&radius_km=30`: a JSON snapshot every 5 s:

  ```json
  {
    "type": "snapshot",
    "time": 1784203200000,
    "aircraft": [
      {
        "id": "3fa0c2d9e1",
        "lat": 47.81,
        "lon": 13.62,
        "alt_m": 1840,
        "climb_ms": 1.8,
        "circling": true,
        "track_deg": 120,
        "speed_kmh": 32,
        "age_s": 3,
        "type": "paraglider"
      }
    ],
    "thermals": [
      { "lat": 47.81, "lon": 13.62, "climb_ms": 1.9, "top_m": 1900, "age_s": 3, "pilots": 2 }
    ]
  }
  ```

  The radius is capped at 100 km (`MAX_RADIUS_KM`). A client may send
  `{"lat": .., "lon": .., "radius_km": ..}` to move its subscription; the ThermalPath app
  reconnects instead when the pilot has moved more than 5 km. Browser connections are only
  accepted from `ALLOWED_ORIGINS`.

## How it works

- **Feed:** a read-only APRS-IS login to `aprs.glidernet.org:14580`
  (`user TPRELAY pass -1 vers thermalpath-relay 0.1 filter r/47.8/13.6/250`), with a keepalive
  every 4 minutes and reconnect with backoff.
- **Parser** (`app/aprs.py`, own small parser with tests instead of `ogn-client`, to keep the
  image small and to control the privacy flags): position, `!Wxy!` precision, course/speed,
  altitude, the `idXXYYYYYY` flags (stealth, no-tracking, aircraft type, address type), climb
  (`fpm`) and turn rate (`rot`). Receiver beacons, status lines, server comments and beacons
  without an `id` field (whose privacy flags cannot be checked) are dropped.
- **Aircraft:** only gliders, hang gliders and paragliders are kept. Climb = least-squares slope
  of altitude over the last 30 s of positions (≥ 8 s span), else the reported `fpm`.
  Circling = the heading turns ≥ 300° within 40 s.
- **Live thermals:** while an aircraft circles and climbs ≥ 0.5 m/s, the centre of its last
  40 s of positions is a thermal sample. Samples within 500 m merge (position and climb as an
  exponential average, top = highest altitude seen, pilots counted). Aircraft are forgotten
  after 5 minutes without data, thermals after 15 minutes. The app uses thermals up to
  10 minutes old (fresher counts more).

## OGN data usage rules

The relay follows the OGN data usage rules (opt-in/opt-out of tracking, see
[glidernet.org](https://www.glidernet.org)):

- Aircraft with the **no-tracking** or **stealth** flag in their beacon are never stored or
  streamed. Anything already stored for an aircraft is deleted as soon as such a beacon arrives.
- The **OGN device database** (DDB, `ddb.glidernet.org`) is downloaded at start and every 6 h;
  devices registered as **not tracked** are dropped. Devices that are not "identified" must not
  be shown with registration or name: the relay never streams identities at all.
- **No identities:** clients get a keyed hash as aircraft id that changes every UTC day, never
  the device address, registration or competition number.
- **No history:** everything is in memory and kept for minutes only; nothing is logged or
  written to disk. The app rounds the pilot's position to 0.01° when it subscribes.
- **Attribution:** "Open Glider Network (OGN)" in `/`, `/health` and the app's About dialog.

If the DDB cannot be downloaded the relay still runs and honours the beacon flags; `/health`
shows `"ddb": {"loaded": false}`.

## Configuration (environment)

| Variable                                                   | Default                                  | Meaning                          |
| ---------------------------------------------------------- | ---------------------------------------- | -------------------------------- |
| `OGN_ENABLED`                                              | `1`                                      | Connect to OGN (off in tests)    |
| `OGN_HOST`, `OGN_PORT`                                     | `aprs.glidernet.org`, `14580`            | APRS server                      |
| `OGN_FILTER_LAT`, `OGN_FILTER_LON`, `OGN_FILTER_RADIUS_KM` | `47.8`, `13.6`, `250`                    | Region served (range filter)     |
| `DDB_ENABLED`                                              | `1`                                      | Download the OGN device database |
| `PUSH_INTERVAL_S`                                          | `5`                                      | Snapshot interval                |
| `MAX_RADIUS_KM`, `MAX_CLIENTS`                             | `100`, `200`                             | Limits                           |
| `ALLOWED_ORIGINS`                                          | GitHub Pages + local dev/preview origins | Comma-separated browser origins  |
| `PORT`                                                     | `8080` (Docker)                          | HTTP port                        |

There are no secrets: the APRS login is read-only with passcode `-1`.

## Development

```bash
cd server
python3.12 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
ruff check . && ruff format --check .
pytest
OGN_ENABLED=1 uvicorn app.main:app --reload --port 8000   # then open http://localhost:8000/health
```

Point the app at it with `VITE_RELAY_URL=http://localhost:8000 npm run dev`.

Tests use synthetic APRS lines (`tests/aprs_synth.py`, `tests/fixtures/sample_beacons.txt`
with the OGN documentation example) because OGN is not reachable from the build environment;
the APRS client is tested against a local fake APRS server. CI runs `ruff` and `pytest`
(`.github/workflows/deploy.yml`, job `server`). The Docker image was not built in the build
environment (no Docker daemon there).

## Deploy

The relay must run as **one always-on instance** (the OGN connection and the state live in the
process). It needs about 64–128 MB of RAM.

### Fly.io

```bash
cd server
fly launch --copy-config --no-deploy     # uses fly.toml; pick a unique app name
fly deploy
curl https://<app>.fly.dev/health
```

`fly.toml` keeps one machine running (`auto_stop_machines = "off"`) and checks `/health`.

### Azure Container Apps

```bash
cd server
az group create -n thermalpath -l westeurope
az containerapp up -n thermalpath-relay -g thermalpath --source . \
  --ingress external --target-port 8080
# Exactly one replica, always on:
az containerapp update -n thermalpath-relay -g thermalpath --min-replicas 1 --max-replicas 1
```

WebSockets work with Container Apps' HTTP ingress.

### Connect the app

Add a repository **variable** (Settings → Secrets and variables → Actions → Variables)
`VITE_RELAY_URL`, e.g. `https://thermalpath-relay.fly.dev`. The build step in
`.github/workflows/deploy.yml` already passes it to Vite; the next deploy shows live pilots in
Fly mode. If you use another domain for the app, add it to `ALLOWED_ORIGINS`.
