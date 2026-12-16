import { create } from 'zustand';

export type AirspaceStatus = 'noKey' | 'zoomIn' | 'loading' | 'ready' | 'error';

interface AirspaceState {
  status: AirspaceStatus;
  count: number;
  set: (status: AirspaceStatus, count?: number) => void;
}

export const useAirspaceStore = create<AirspaceState>((set) => ({
  status: 'noKey',
  count: 0,
  set: (status, count = 0) => set({ status, count }),
}));
