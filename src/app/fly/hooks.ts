import { useEffect } from 'react';
import i18n from '../../i18n';
import { config } from '../../config';
import { defaultHour, type BBox } from '../../lib/forecast';
import {
  INITIAL_CUE_STATE,
  compassFromOrientation,
  cueText,
  flyAreaBBox,
  needsArea,
  needsResubscribe,
  parseRelayMessage,
  relaySocketUrl,
  replayAt,
  replayTrack,
  shouldSpeak,
  type CueState,
  type GpsFix,
  type ReplayPoint,
} from '../../lib/fly';
import { parseIgc } from '../../lib/igc';
import { distanceM, type LatLon } from '../../lib/routing';
import { useAirspaceStore } from '../../store/airspaceStore';
import { useForecastStore } from '../../store/forecastStore';
import { useHotspotStore } from '../../store/hotspotStore';
import { useTerrainStore } from '../../store/terrainStore';
import { useFlyStore, type GpsError } from '../../store/flyStore';
import { flyView } from './view';

const fly = () => useFlyStore.getState();

function toFix(p: GeolocationPosition): GpsFix {
  const c = p.coords;
  return {
    time: p.timestamp,
    lat: c.latitude,
    lon: c.longitude,
    alt: c.altitude,
    accuracy: c.accuracy,
    altAccuracy: c.altitudeAccuracy,
    heading: c.heading,
    speed: c.speed,
  };
}

function gpsError(e: GeolocationPositionError): GpsError {
  return e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable';
}

/** Device GPS: watchPosition, or polling every 10 s in battery saver mode. */
export function useGpsSource(active: boolean, batterySaver: boolean) {
  useEffect(() => {
    if (!active) return;
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
    if (!geo) {
      fly().setGpsError('unsupported');
      return;
    }
    const onPos = (p: GeolocationPosition) => fly().addFix(toFix(p));
    const onErr = (e: GeolocationPositionError) => {
      // A timeout while fixes keep coming is not worth a message.
      if (e.code === 3 && fly().fixes.length > 0) return;
      fly().setGpsError(gpsError(e));
    };
    const opts: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 };
    if (batterySaver) {
      const poll = () => geo.getCurrentPosition(onPos, onErr, { ...opts, maximumAge: 5_000 });
      poll();
      const id = setInterval(poll, config.fly.batteryGpsMs);
      return () => clearInterval(id);
    }
    const id = geo.watchPosition(onPos, onErr, opts);
    return () => geo.clearWatch(id);
  }, [active, batterySaver]);
}

let demoTrack: Promise<ReplayPoint[]> | null = null;
/** The synthetic demo flight (tests/fixtures/igc/fly-demo.igc), loaded on first use. */
function loadDemoTrack(): Promise<ReplayPoint[]> {
  demoTrack ??= import('../../../tests/fixtures/igc/fly-demo.igc?raw').then((m) =>
    replayTrack(parseIgc(m.default)),
  );
  return demoTrack;
}

/** Demo / simulation: replays the synthetic IGC as if it were the GPS. */
export function useDemoSource(active: boolean, batterySaver: boolean) {
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let flightMs = 0;
    let lastReal = Date.now();
    void loadDemoTrack().then((track) => {
      if (cancelled) return;
      const tick = () => {
        const now = Date.now();
        flightMs += (now - lastReal) * fly().demoSpeed;
        lastReal = now;
        const fix = replayAt(track, flightMs);
        if (fix) fly().addFix(fix);
      };
      tick();
      timer = setInterval(tick, batterySaver ? config.fly.batteryGpsMs : config.fly.demoTickMs);
    });
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, batterySaver]);
}

interface OrientationEventWithCompass extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

/** iOS asks for permission to read the compass; must run inside a tap handler. */
export async function requestCompassPermission(): Promise<void> {
  const D = (typeof window !== 'undefined' ? window.DeviceOrientationEvent : undefined) as
    (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | undefined;
  try {
    await D?.requestPermission?.();
  } catch {
    // Denied or not needed: the GPS course is used instead.
  }
}

/** Device compass (used while slow; the GPS course is preferred when moving). */
export function useCompass(active: boolean) {
  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    let last = -999;
    const angle = () => (typeof screen !== 'undefined' ? (screen.orientation?.angle ?? 0) : 0);
    const onEvent = (e: Event) => {
      const o = e as OrientationEventWithCompass;
      const deg = compassFromOrientation(
        { alpha: o.alpha, absolute: o.absolute, webkitCompassHeading: o.webkitCompassHeading },
        angle(),
      );
      if (deg === null) return;
      const diff = Math.abs(((deg - last + 540) % 360) - 180);
      if (diff < 3) return;
      last = deg;
      fly().setCompass(deg);
    };
    window.addEventListener('deviceorientationabsolute', onEvent);
    window.addEventListener('deviceorientation', onEvent);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onEvent);
      window.removeEventListener('deviceorientation', onEvent);
      fly().setCompass(null);
    };
  }, [active]);
}

/** Keep the screen on (Screen Wake Lock API); re-acquired when the page becomes visible. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const wl = typeof navigator !== 'undefined' ? navigator.wakeLock : undefined;
    if (!wl) {
      fly().setWakeLock('unsupported');
      return;
    }
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        const s = await wl.request('screen');
        if (cancelled) {
          void s.release();
          return;
        }
        sentinel = s;
        fly().setWakeLock('active');
        s.addEventListener('release', () => {
          if (!cancelled) fly().setWakeLock('idle');
        });
      } catch {
        if (!cancelled) fly().setWakeLock('error');
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released))
        void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release().catch(() => undefined);
      fly().setWakeLock('idle');
    };
  }, [active]);
}

/** Load the forecast, terrain and airspace around the pilot (today, current hour). */
export function useFlyArea(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let requested: BBox | null = null;
    const request = (p: LatLon) => {
      const f = useForecastStore.getState();
      const c = config.forecast;
      const today = f.dates[0]!;
      const hour = defaultHour(new Date(), c.firstHour, c.lastHour, true);
      if (f.date !== today || f.hour !== hour) useForecastStore.setState({ date: today, hour });
      requested = flyAreaBBox(p, config.fly.areaRadiusKm);
      f.setView(requested, 10);
    };
    const check = () => {
      const fix = fly().fixes.at(-1);
      if (fix && needsArea(fix, requested, config.fly.areaMarginKm)) request(fix);
    };
    // The forecast hour follows the clock. Asking for the same area again loads nothing, unless
    // it failed before or has become old.
    const minutely = setInterval(() => {
      const f = useForecastStore.getState();
      const c = config.forecast;
      const hour = defaultHour(new Date(), c.firstHour, c.lastHour, true);
      if (f.date === f.dates[0] && f.hour !== hour) f.setHour(hour);
      if (requested) f.setView(requested, 10);
    }, 60_000);
    check();
    const unsub = useFlyStore.subscribe((s, prev) => {
      if (s.fixes !== prev.fixes) check();
    });
    return () => {
      unsub();
      clearInterval(minutely);
    };
  }, [active]);
}

/** Re-route every 30 s (90 s in battery saver), on new data, and when the target is reached. */
export function useReroute(active: boolean, batterySaver: boolean) {
  useEffect(() => {
    if (!active) return;
    const reroute = () => fly().reroute();
    const id = setInterval(
      reroute,
      batterySaver ? config.fly.batteryRerouteMs : config.fly.rerouteMs,
    );
    const unsubs = [
      useForecastStore.subscribe((s, p) => {
        if (s.forecast !== p.forecast || s.hour !== p.hour) reroute();
      }),
      useTerrainStore.subscribe((s, p) => {
        if (s.terrain !== p.terrain) reroute();
      }),
      useAirspaceStore.subscribe((s, p) => {
        if (s.collection !== p.collection) reroute();
      }),
      useHotspotStore.subscribe((s, p) => {
        if (s.provider !== p.provider) reroute();
      }),
      useFlyStore.subscribe((s, p) => {
        if (s.fixes === p.fixes) return;
        const fix = s.fixes.at(-1);
        if (!fix) return;
        const recent = s.decidedAt !== null && Date.now() - s.decidedAt < 5_000;
        if (!s.decision && !recent) return reroute();
        const t = s.decision?.target;
        if (t && !recent && distanceM(fix, t) < config.fly.targetReachedM) reroute();
        else if (s.decision && !t && s.taskNext !== p.taskNext) reroute();
        else if (s.taskNext !== p.taskNext) reroute();
      }),
    ];
    reroute();
    return () => {
      clearInterval(id);
      unsubs.forEach((u) => u());
    };
  }, [active, batterySaver]);
}

/** Spoken cues (Web Speech API), rate-limited; the text is also shown on screen. */
export function useCues(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let state: CueState = INITIAL_CUE_STATE;
    const speak = () => {
      const s = fly();
      const v = flyView(s);
      if (!v.target || v.distanceM === null || v.bearingDeg === null) return;
      const now = Date.now();
      if (
        !shouldSpeak(state, now, v.target.id, v.margin, {
          minIntervalMs: config.fly.cues.minIntervalMs,
          repeatMs: config.fly.cues.repeatMs,
        })
      )
        return;
      const lang = i18n.language?.startsWith('de') ? 'de' : 'en';
      const text = cueText(
        (key, params) => i18n.t(key, { ...params }),
        { target: v.target, distanceM: v.distanceM, bearingDeg: v.bearingDeg, margin: v.margin },
        lang,
      );
      state = { lastAt: now, lastTargetId: v.target.id, lastMargin: v.margin };
      s.setLastCue(text);
      if (s.muted) return;
      const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
      if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === 'de' ? 'de-DE' : 'en-GB';
      synth.cancel();
      synth.speak(u);
    };
    const unsub = useFlyStore.subscribe((s, p) => {
      if (s.fixes !== p.fixes || s.decision !== p.decision) speak();
    });
    return () => {
      unsub();
      if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    };
  }, [active]);
}

/** Live nearby-pilot data from the OGN relay over WebSocket (only when VITE_RELAY_URL is set). */
export function useRelay(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const base = config.fly.relayUrl;
    if (!base) {
      fly().setLive({ status: 'off', aircraft: [], thermals: [], at: null });
      return;
    }
    let ws: WebSocket | null = null;
    let centre: LatLon | null = null;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    let resubscribing = false;
    const schedule = (ms?: number) => {
      const r = config.fly.relayRetryMs;
      timer = setTimeout(connect, ms ?? r[Math.min(retry++, r.length - 1)]);
    };
    function connect() {
      const fix = fly().fixes.at(-1);
      if (!fix) return schedule(2_000);
      centre = { lat: fix.lat, lon: fix.lon };
      fly().setLive({ status: 'connecting' });
      try {
        ws = new WebSocket(relaySocketUrl(base, centre, config.fly.relayRadiusKm));
      } catch {
        fly().setLive({ status: 'error' });
        return schedule();
      }
      ws.onopen = () => {
        retry = 0;
        fly().setLive({ status: 'connected' });
      };
      ws.onmessage = (e: MessageEvent) => {
        const m = parseRelayMessage(String(e.data));
        if (m)
          fly().setLive({
            status: 'connected',
            aircraft: m.aircraft,
            thermals: m.thermals,
            at: Date.now(),
          });
      };
      ws.onclose = () => {
        ws = null;
        if (closed) return;
        if (resubscribing) {
          resubscribing = false;
          return schedule(0);
        }
        fly().setLive({ status: 'error' });
        schedule();
      };
      ws.onerror = () => ws?.close();
    }
    const unsub = useFlyStore.subscribe((s, p) => {
      if (s.fixes === p.fixes) return;
      const fix = s.fixes.at(-1);
      if (fix && ws && needsResubscribe(centre, fix, config.fly.relayResubscribeKm)) {
        resubscribing = true;
        ws.close();
      }
    });
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      unsub();
      ws?.close();
      fly().setLive({ status: 'off', aircraft: [], thermals: [], at: null });
    };
  }, [active]);
}
