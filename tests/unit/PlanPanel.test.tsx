import { render, screen, fireEvent, act, within } from '@testing-library/react';
import i18n from '../../src/i18n';
import { PlanPanel } from '../../src/components/plan/PlanPanel';
import { usePlanStore } from '../../src/store/planStore';
import { DEFAULT_PLAN_SETTINGS, PLANS_STORAGE_KEY } from '../../src/lib/plans';
import { runPlanner } from '../../src/app/plan/runPlanner';
import { useForecastStore } from '../../src/store/forecastStore';
import { useMapStore } from '../../src/store/mapStore';
import { plannerData, plannerDate, plannerSettings } from './helpers/planner';
import { mockViewport } from './helpers/viewport';

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  localStorage.clear();
  usePlanStore.setState({
    ...DEFAULT_PLAN_SETTINGS,
    status: 'idle',
    outcome: null,
    selected: 0,
    view: 'task',
    saved: [],
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ meta: {}, sites: [] }))),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe('PlanPanel', () => {
  it('guides through setting the task by tapping', () => {
    render(<PlanPanel />);
    expect(screen.getByTestId('plan-hint')).toHaveTextContent('set: Launch');
    const compute = screen.getByRole('button', { name: 'Find routes' });
    expect(compute).toBeDisabled();
    act(() => usePlanStore.getState().tap({ lat: 47.9, lon: 13.8, name: 'Test launch' }));
    expect(screen.getByTestId('plan-points')).toHaveTextContent('Test launch');
    expect(screen.getByTestId('plan-hint')).toHaveTextContent('set: Goal');
    act(() => usePlanStore.getState().tap({ lat: 48.01234, lon: 14.1 }));
    // A point far from anything named: where it lies from the launch, and its position.
    expect(screen.getByTestId('plan-points')).toHaveTextContent('48.0123, 14.1000');
    expect(screen.getByTestId('plan-points')).toHaveTextContent('26 km NE of the launch');
    expect(screen.getByTestId('plan-hint')).toHaveTextContent('Task complete, 25.');
    expect(compute).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Triangle' }));
    expect(screen.getByTestId('plan-points')).toHaveTextContent('Turnpoint 2');
    expect(screen.getByTestId('plan-hint')).toHaveTextContent('set: Turnpoint 2');
    expect(compute).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Launch' }));
    expect(usePlanStore.getState().launch).toBeNull();
  });

  it('always warns when the route cannot be checked against airspace (no key)', () => {
    mockViewport(390);
    render(<PlanPanel />);
    expect(screen.getByRole('alert')).toHaveTextContent('NOT checked against airspace');
    // Still shown with the panel collapsed.
    fireEvent.click(screen.getByRole('button', { name: 'Hide plan panel' }));
    expect(screen.getByRole('alert')).toHaveTextContent('NOT checked against airspace');
  });

  it('sets the glider and the safety margin, and validates a custom polar', () => {
    render(<PlanPanel />);
    const row = screen.getByRole('button', { name: /^Glider and safety margin/ });
    expect(row).toHaveTextContent('EN-B · arrive 300 m above terrain');
    expect(row).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(row);
    fireEvent.click(screen.getByRole('button', { name: 'Larger margin' }));
    expect(usePlanStore.getState().glideMarginM).toBe(350);
    expect(row).toHaveTextContent('arrive 350 m above terrain');
    expect(
      screen.getByText(/Trim 38 km\/h · best glide 9:1 · min sink 1.1 m\/s/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('Min sink (m/s)'), { target: { value: '0.2' } });
    expect(screen.getByText('Min sink must be 0.5–3 m/s.')).toBeInTheDocument();
  });

  describe('with a route', () => {
    beforeEach(() => {
      useForecastStore.setState({ date: plannerDate, hour: 14, status: 'idle' });
      usePlanStore.setState({
        ...plannerSettings,
        outcome: runPlanner(plannerSettings, plannerData()),
        view: 'route',
      });
    });

    it('shows the routes to compare and the way step by step', () => {
      render(<PlanPanel />);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('West → Goal');
      expect(screen.getByRole('alert')).toHaveTextContent('NOT checked against airspace');
      const best = within(screen.getByTestId('plan-routes')).getAllByRole('button')[0]!;
      expect(best).toHaveTextContent(/Suggested route.*km · \d+ thermals?.*Confidence \d+ %/);
      expect(best).toHaveAttribute('aria-pressed', 'true');

      const steps = within(screen.getByTestId('plan-waypoints')).getAllByRole('listitem');
      expect(steps[0]).toHaveAttribute('data-kind', 'launch');
      expect(steps[0]).toHaveTextContent('14:00');
      expect(steps.at(-1)).toHaveAttribute('data-kind', 'goal');
      const thermal = steps.find((li) => li.dataset.kind === 'thermal')!;
      expect(thermal).toHaveTextContent(/Thermal\d+ → \d+ m\d+\+\d\.\d m\/s, \d+ min/);
      // Pointing at a step points at its place on the map.
      fireEvent.mouseEnter(thermal);
      expect(useMapStore.getState().probe).toMatchObject({ lat: expect.any(Number) });
      fireEvent.mouseLeave(screen.getByTestId('plan-waypoints'));
      expect(useMapStore.getState().probe).toBeNull();
    });

    it('goes back to the task, keeping it', () => {
      render(<PlanPanel />);
      fireEvent.click(screen.getByRole('button', { name: 'Edit task' }));
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Plan a route');
      expect(screen.getByTestId('plan-points')).toHaveTextContent('West');
      expect(screen.getByRole('button', { name: 'Find routes' })).toBeEnabled();
    });

    it('explains when there is no route and keeps the take-off time at hand', () => {
      const outcome = usePlanStore.getState().outcome!;
      if (outcome.kind !== 'done') throw new Error('no outcome');
      usePlanStore.setState({
        outcome: {
          ...outcome,
          profiles: [],
          result: {
            ...outcome.result,
            status: 'noRoute',
            noRouteReason: 'gap',
            best: null,
            alternatives: [],
          },
        },
      });
      render(<PlanPanel />);
      expect(screen.getByTestId('plan-status')).toHaveTextContent('No route found for 14:00');
      expect(screen.getByRole('slider', { name: 'Take-off time' })).toHaveValue('14');
      expect(screen.queryByTestId('plan-routes')).toBeNull();
      expect(screen.queryByRole('button', { name: 'GPX' })).toBeNull();
    });
  });

  it('moves the map to the task area when it is not loaded', () => {
    usePlanStore.setState({ launch: { lat: 47.9, lon: 13.8 }, points: [{ lat: 48, lon: 14 }] });
    render(<PlanPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Find routes' }));
    expect(usePlanStore.getState().status).toBe('needsArea');
    expect(usePlanStore.getState().fit?.bbox[0]).toBeLessThan(13.8);
    expect(screen.getByTestId('plan-status')).toHaveTextContent('Moving the map');
  });

  it('saves, loads and deletes plans in localStorage', () => {
    usePlanStore.setState({
      launch: { lat: 47.9, lon: 13.8, name: 'Gmundnerberg' },
      points: [{ lat: 48, lon: 14 }],
      polarId: 'en-c',
    });
    render(<PlanPanel />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Plan name' }), {
      target: { value: 'Morning task' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(localStorage.getItem(PLANS_STORAGE_KEY)).toContain('Morning task');
    expect(screen.getByTestId('saved-plans')).toHaveTextContent('Morning task');

    act(() => usePlanStore.getState().clearTask());
    act(() => usePlanStore.getState().setPolarId('en-a'));
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    expect(usePlanStore.getState().launch?.name).toBe('Gmundnerberg');
    expect(usePlanStore.getState().polarId).toBe('en-c');

    fireEvent.click(screen.getByRole('button', { name: 'Delete Morning task' }));
    expect(screen.getByText('No saved plans yet.')).toBeInTheDocument();
    expect(localStorage.getItem(PLANS_STORAGE_KEY)).not.toContain('Morning task');
  });
});
