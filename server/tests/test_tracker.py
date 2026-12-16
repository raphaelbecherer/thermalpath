from datetime import UTC, datetime, timedelta

import pytest

from app.aprs import parse_beacon
from app.tracker import Tracker, least_squares_slope

from .aprs_synth import NO_TRACKING, POWERED, STEALTH, beacon, circling, gliding

T0 = datetime(2026, 7, 16, 12, 0, 0, tzinfo=UTC)
LAT, LON = 47.8, 13.6


def feed(tr: Tracker, lines, now: datetime | None = None) -> int:
    n = 0
    for line in lines:
        b = parse_beacon(line, now or T0)
        assert b is not None, line
        n += tr.ingest(b, (now or T0).timestamp() + 70)
    return n


def test_least_squares():
    assert least_squares_slope([(0, 0), (1, 2), (2, 4)]) == pytest.approx(2)
    assert least_squares_slope([(0, 0), (1, 1)]) is None
    assert least_squares_slope([(1, 0), (1, 1), (1, 2)]) is None


def test_circling_climb_becomes_a_live_thermal():
    tr = Tracker(secret=b"k")
    assert feed(tr, circling("AAA001", T0, LAT, LON, 1500, climb=2.0, seconds=60)) == 31
    a = tr.aircraft["AAA001"]
    assert tr.climb(a) == pytest.approx(2.0, abs=0.05)
    assert tr.circling(a)
    assert abs(tr.turned_deg(a)) > 300
    assert len(tr.thermals) == 1
    th = tr.thermals[0]
    assert th.climb_ms == pytest.approx(2.0, abs=0.1)
    assert th.top_m == pytest.approx(1620, abs=1)
    # Centre within ~50 m of the circle centre.
    assert abs(th.lat - LAT) * 111_195 < 60
    # A second pilot in the same thermal merges into it.
    feed(tr, circling("AAA002", T0 + timedelta(seconds=10), LAT + 0.001, LON, 1400, climb=1.0))
    assert len(tr.thermals) == 1
    assert len(tr.thermals[0].pilots) == 2
    assert tr.thermals[0].climb_ms < 2.0


def test_gliding_is_not_a_thermal():
    tr = Tracker()
    feed(tr, gliding("BBB001", T0, LAT, LON, 2000, sink=1.2))
    a = tr.aircraft["BBB001"]
    assert tr.climb(a) == pytest.approx(-1.2, abs=0.05)
    assert not tr.circling(a)
    assert tr.thermals == []
    # Circling in sink (searching) is no thermal either.
    feed(tr, circling("BBB002", T0, LAT, LON + 0.1, 2000, climb=-1.0))
    assert tr.circling(tr.aircraft["BBB002"])
    assert tr.thermals == []


def test_climb_falls_back_to_the_reported_value():
    tr = Tracker()
    feed(tr, [beacon("CCC001", 0x1E, T0, LAT, LON, 1500, climb_ms=1.4)])
    assert tr.climb(tr.aircraft["CCC001"]) == pytest.approx(1.4, abs=0.01)


def test_privacy_flags_and_device_database_are_honoured():
    blocked = {"DDB001"}
    tr = Tracker(blocked=lambda a: a in blocked)
    assert feed(tr, circling("5E0001", T0, LAT, LON, 1500, flags=0x1E | STEALTH)) == 0
    assert feed(tr, circling("4E0001", T0, LAT, LON, 1500, flags=0x1E | NO_TRACKING)) == 0
    assert feed(tr, circling("DDB001", T0, LAT, LON, 1500)) == 0
    assert tr.aircraft == {}
    assert tr.thermals == []
    assert tr.dropped_privacy == 3 * 31
    # An aircraft that switches no-tracking on mid-flight is forgotten at once.
    feed(tr, circling("EE0001", T0, LAT, LON, 1500, seconds=10))
    assert "EE0001" in tr.aircraft
    feed(tr, [beacon("EE0001", 0x1E | NO_TRACKING, T0 + timedelta(seconds=20), LAT, LON, 1600)])
    assert "EE0001" not in tr.aircraft


def test_only_soaring_aircraft_and_no_duplicates():
    tr = Tracker()
    assert feed(tr, circling("DD0001", T0, LAT, LON, 1500, flags=POWERED)) == 0
    line = beacon("D00001", 0x1E, T0, LAT, LON, 1500)
    assert feed(tr, [line, line, line]) == 1
    # Too old or in the future (clock) is dropped.
    b = parse_beacon(line, T0)
    assert b is not None
    assert not tr.ingest(b, T0.timestamp() + 3600)


def test_snapshot_is_anonymous_and_filtered_by_radius():
    tr = Tracker(secret=b"k")
    feed(tr, circling("AAA001", T0, LAT, LON, 1500))
    feed(tr, gliding("FA0001", T0, LAT + 1.0, LON, 1500))
    now = T0.timestamp() + 65
    snap = tr.snapshot(LAT, LON, 30, now)
    assert snap["type"] == "snapshot"
    assert len(snap["aircraft"]) == 1
    a = snap["aircraft"][0]
    assert a["type"] == "paraglider"
    assert a["circling"] is True
    assert a["climb_ms"] == pytest.approx(2.0, abs=0.1)
    assert a["age_s"] == 5
    assert "AAA001" not in str(snap)
    assert a["id"] == tr.anon_id("AAA001", now)
    assert tr.anon_id("AAA001", now) != tr.anon_id("AAA001", now + 86400)
    assert len(snap["thermals"]) == 1
    assert snap["thermals"][0]["pilots"] == 1
    assert len(tr.snapshot(LAT + 1.0, LON, 30, now)["aircraft"]) == 1
    assert len(tr.snapshot(LAT, LON, 200, now)["aircraft"]) == 2


def test_prune_forgets_old_aircraft_and_thermals():
    tr = Tracker()
    feed(tr, circling("AAA001", T0, LAT, LON, 1500))
    end = T0.timestamp() + 60
    tr.prune(end + 200)
    assert tr.aircraft and tr.thermals
    tr.prune(end + 301)
    assert not tr.aircraft and tr.thermals
    tr.prune(end + 901)
    assert not tr.thermals
