import { render, screen, fireEvent, act } from '@testing-library/react';
import i18n from '../../src/i18n';
import { PlanPanel } from '../../src/components/plan/PlanPanel';
import { usePlanStore } from '../../src/store/planStore';
import { DEFAULT_PLAN_SETTINGS, PLANS_STORAGE_KEY } from '../../src/lib/plans';
import { mockViewport } from './helpers/viewport';

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  localStorage.clear();
  usePlanStore.setState({ ...DEFAULT_PLAN_SETTINGS, status: 'idle', outcome: null, saved: [] });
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
    const compute = screen.getByRole('button', { name: 'Compute route' });
    expect(compute).toBeDisabled();
    act(() => usePlanStore.getState().tap({ lat: 47.9, lon: 13.8, name: 'Test launch' }));
    expect(screen.getByTestId('plan-points')).toHaveTextContent('Test launch');
    expect(screen.getByTestId('plan-hint')).toHaveTextContent('set: Goal');
    act(() => usePlanStore.getState().tap({ lat: 48.01234, lon: 14.1 }));
    expect(screen.getByTestId('plan-points')).toHaveTextContent('48.0123, 14.1000');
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

  it('validates a custom polar', () => {
    render(<PlanPanel />);
    expect(
      screen.getByText(/Trim 38 km\/h · best glide 9:1 · min sink 1.1 m\/s/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('Min sink (m/s)'), { target: { value: '0.2' } });
    expect(screen.getByText('Min sink must be 0.5–3 m/s.')).toBeInTheDocument();
  });

  it('moves the map to the task area when it is not loaded', () => {
    usePlanStore.setState({ launch: { lat: 47.9, lon: 13.8 }, points: [{ lat: 48, lon: 14 }] });
    render(<PlanPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Compute route' }));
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
