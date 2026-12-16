import {
  DEFAULT_PLAN_SETTINGS,
  MAX_SAVED_PLANS,
  PLANS_STORAGE_KEY,
  addTap,
  isComplete,
  loadPlans,
  parsePlan,
  parsePlans,
  serializePlans,
  storePlans,
  taskPoints,
  upsertPlan,
  type PlanSettings,
  type SavedPlan,
} from '../../src/lib/plans';

const L = { lat: 47.9, lon: 13.8, name: 'Launch', altitude: 1000 };
const A = { lat: 48, lon: 13.9 };
const B = { lat: 47.8, lon: 14.1 };

const plan = (over: Partial<SavedPlan> = {}): SavedPlan => ({
  ...DEFAULT_PLAN_SETTINGS,
  id: 'p1',
  name: 'Test',
  savedAt: '2026-06-01T08:00:00.000Z',
  launch: L,
  points: [A],
  ...over,
});

describe('task assembly', () => {
  it('goal and triangle tasks', () => {
    const goal: PlanSettings = { ...DEFAULT_PLAN_SETTINGS, launch: L, points: [A] };
    expect(isComplete(goal)).toBe(true);
    expect(taskPoints(goal)).toEqual([L, A]);
    const tri: PlanSettings = { ...goal, mode: 'triangle' };
    expect(isComplete(tri)).toBe(false);
    expect(taskPoints(tri)).toEqual([]);
    expect(taskPoints({ ...tri, points: [A, B] })).toEqual([L, A, B, L]);
    expect(isComplete({ ...goal, launch: null })).toBe(false);
  });

  it('taps fill the launch, then the points, then replace the last one', () => {
    let s: PlanSettings = { ...DEFAULT_PLAN_SETTINGS, mode: 'triangle' };
    s = { ...s, ...addTap(s, L) };
    expect(s.launch).toEqual(L);
    s = { ...s, ...addTap(s, A) };
    s = { ...s, ...addTap(s, B) };
    expect(s.points).toEqual([A, B]);
    s = { ...s, ...addTap(s, { lat: 1, lon: 2 }) };
    expect(s.points).toEqual([A, { lat: 1, lon: 2 }]);
    const g = { ...DEFAULT_PLAN_SETTINGS, launch: L, points: [A, B] };
    expect(addTap(g, { lat: 3, lon: 4 }).points).toEqual([{ lat: 3, lon: 4 }]);
  });
});

describe('plan storage', () => {
  it('round-trips through JSON', () => {
    const list = [plan(), plan({ id: 'p2', mode: 'triangle', points: [A, B], polarId: 'custom' })];
    expect(parsePlans(serializePlans(list))).toEqual(list);
  });

  it('skips invalid entries and survives garbage', () => {
    expect(parsePlans(null)).toEqual([]);
    expect(parsePlans('{not json')).toEqual([]);
    expect(parsePlans('[]')).toEqual([]);
    const text = JSON.stringify({
      plans: [
        plan(),
        { ...plan(), id: 'bad1', launch: { lat: 'x', lon: 1 } },
        { ...plan(), id: 'bad2', mode: 'loop' },
        { ...plan(), id: 'bad3', polarId: 'en-d' },
        { ...plan(), id: 'bad4', points: [{ lat: 95, lon: 0 }] },
        'nope',
      ],
    });
    expect(parsePlans(text).map((p) => p.id)).toEqual(['p1']);
  });

  it('fills defaults for missing optional fields and trims extra points', () => {
    const p = parsePlan({
      id: 'x',
      name: 'n',
      mode: 'goal',
      launch: null,
      points: [A, B],
      polarId: 'en-c',
    })!;
    expect(p.points).toEqual([A]);
    expect(p.glideMarginM).toBe(300);
    expect(p.customPolar.trimSpeedKmh).toBe(38);
  });

  it('upserts newest first and caps the list', () => {
    let list: SavedPlan[] = [];
    for (let i = 0; i < MAX_SAVED_PLANS + 5; i++) list = upsertPlan(list, plan({ id: `p${i}` }));
    expect(list).toHaveLength(MAX_SAVED_PLANS);
    expect(list[0]!.id).toBe(`p${MAX_SAVED_PLANS + 4}`);
    list = upsertPlan(list, plan({ id: 'p10', name: 'renamed' }));
    expect(list[0]).toMatchObject({ id: 'p10', name: 'renamed' });
    expect(list.filter((p) => p.id === 'p10')).toHaveLength(1);
  });

  it('loads and stores via a Storage, tolerating failures', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    expect(storePlans(storage, [plan()])).toBe(true);
    expect(mem.has(PLANS_STORAGE_KEY)).toBe(true);
    expect(loadPlans(storage)).toEqual([plan()]);
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadPlans(broken)).toEqual([]);
    expect(storePlans(broken, [plan()])).toBe(false);
    expect(storePlans(null, [])).toBe(false);
  });
});
