import { useFlyStore } from '../../store/flyStore';
import { FlyDisclaimer } from '../../components/fly/FlyDisclaimer';
import { FlyStart } from '../../components/fly/FlyStart';
import { FlyHud } from '../../components/fly/FlyHud';
import {
  useCompass,
  useCues,
  useDemoSource,
  useFlyArea,
  useGpsSource,
  useRelay,
  useReroute,
  useWakeLock,
} from './hooks';
import '../../components/fly/fly.css';

/** Fly tab (SPEC §5 Phase 4). Loaded lazily with its own chunk. */
export default function FlyPage() {
  const ack = useFlyStore((s) => s.ack);
  const source = useFlyStore((s) => s.source);
  const battery = useFlyStore((s) => s.batterySaver);
  const running = ack && source !== null;

  useGpsSource(running && source === 'gps', battery);
  useDemoSource(running && source === 'demo', battery);
  useCompass(running && source === 'gps');
  useWakeLock(running);
  useFlyArea(running);
  useReroute(running, battery);
  useCues(running);
  useRelay(running);

  if (!ack) return <FlyDisclaimer />;
  if (!source) return <FlyStart />;
  return <FlyHud />;
}
