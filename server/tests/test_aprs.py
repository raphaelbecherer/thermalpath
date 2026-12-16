from datetime import UTC, datetime
from pathlib import Path

import pytest

from app.aprs import beacon_time, parse_beacon

from .aprs_synth import NO_TRACKING, PARAGLIDER, STEALTH, beacon

NOW = datetime(2026, 7, 16, 12, 0, 30, tzinfo=UTC)
FIXTURE = Path(__file__).parent / "fixtures" / "sample_beacons.txt"


def test_parses_the_ogn_documentation_example():
    b = parse_beacon(
        "FLRDDA5BA>APRS,qAS,LFMX:/160829h4415.41N/00600.03E'342/049/A=005524 !W52! "
        "id0ADDA5BA -454fpm -1.1rot 8.8dB 0e +51.2kHz gps4x5",
        datetime(2026, 7, 16, 16, 9, 0, tzinfo=UTC),
    )
    assert b is not None
    assert b.address == "DDA5BA"
    assert b.address_type == 2
    assert b.aircraft_type == "tow_plane"
    assert not b.stealth and not b.no_tracking
    assert b.time == datetime(2026, 7, 16, 16, 8, 29, tzinfo=UTC)
    assert b.lat == pytest.approx(44 + 15.415 / 60, abs=1e-9)
    assert b.lon == pytest.approx(6 + 0.032 / 60, abs=1e-9)
    assert b.alt_m == pytest.approx(5524 * 0.3048)
    assert b.track_deg == 342
    assert b.speed_kmh == pytest.approx(49 * 1.852)
    assert b.climb_ms == pytest.approx(-454 * 0.3048 / 60)
    assert b.turn_dps == pytest.approx(-3.3)


def test_fixture_lines():
    parsed = [parse_beacon(line, NOW) for line in FIXTURE.read_text().splitlines()]
    kept = [b for b in parsed if b is not None]
    # Comments, receiver position/status, a beacon without id and junk are dropped.
    assert [b.address for b in kept] == [
        "DDA5BA",
        "DD1234",
        "DD5678",
        "DD9ABC",
        "11468A",
        "4B0E3A",
        "123456",
    ]
    by = {b.address: b for b in kept}
    assert by["DD1234"].aircraft_type == "paraglider"
    assert by["DD1234"].climb_ms == pytest.approx(394 * 0.3048 / 60)
    assert by["DD5678"].stealth and not by["DD5678"].no_tracking
    assert by["DD9ABC"].no_tracking and not by["DD9ABC"].stealth
    assert by["11468A"].aircraft_type == "paraglider"
    assert by["11468A"].track_deg is None  # 000/000 = unknown
    assert by["4B0E3A"].aircraft_type == "jet"
    assert by["123456"].lat < 0 and by["123456"].lon < 0


@pytest.mark.parametrize(
    ("flags", "stealth", "no_tracking"),
    [
        (PARAGLIDER, False, False),
        (PARAGLIDER | STEALTH, True, False),
        (PARAGLIDER | NO_TRACKING, False, True),
    ],
)
def test_privacy_flags(flags, stealth, no_tracking):
    b = parse_beacon(beacon("ABCDEF", flags, NOW, 47.8, 13.6, 1500), NOW)
    assert b is not None
    assert (b.stealth, b.no_tracking) == (stealth, no_tracking)
    assert b.aircraft_type == "paraglider"


def test_round_trip_of_the_synthetic_generator():
    b = parse_beacon(
        beacon(
            "ABCDEF",
            PARAGLIDER,
            NOW,
            47.81234,
            13.65432,
            1834.5,
            track=245,
            speed_kmh=36,
            climb_ms=1.5,
        ),
        NOW,
    )
    assert b is not None
    assert b.lat == pytest.approx(47.81234, abs=2e-5)
    assert b.lon == pytest.approx(13.65432, abs=2e-5)
    assert b.alt_m == pytest.approx(1834.5, abs=0.2)
    assert b.track_deg == 245
    assert b.climb_ms == pytest.approx(1.5, abs=0.01)


def test_time_of_day_wraps_to_the_nearest_day():
    just_after_midnight = datetime(2026, 7, 16, 0, 0, 5, tzinfo=UTC)
    assert beacon_time("235959", just_after_midnight) == datetime(
        2026, 7, 15, 23, 59, 59, tzinfo=UTC
    )
    assert beacon_time("000001", datetime(2026, 7, 15, 23, 59, 58, tzinfo=UTC)).day == 16
    with pytest.raises(ValueError):
        beacon_time("256000", NOW)


@pytest.mark.parametrize(
    "line",
    [
        "",
        "# keepalive",
        "LOWG>OGNSDR,TCPIP*,qAC,GLIDERN2:/120007h4703.50NI01526.00E&/A=001148",
        "FLRDDBEEF>OGFLR,qAS,LOWG:/120008h4748.00N/01336.00E'090/020/A=006562 !W00! +100fpm",
        "FLRDD1234>OGFLR,qAS,LOWG:/996001h4748.00N/01336.00E'090/020/A=006562 id1EDD1234",
        "FLRDD1234>OGFLR,qAS,LOWG:/120001h9948.00N/01336.00E'090/020/A=006562 id1EDD1234",
        "garbage",
    ],
)
def test_ignored_lines(line):
    assert parse_beacon(line, NOW) is None
