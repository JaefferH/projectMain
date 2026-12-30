import { create } from 'zustand';
import { api } from '@/lib/api';
import type { PortalData } from '@/lib/types';

const EMPTY: PortalData = {
  term: null, years: [], classes: [], students: [], teachers: [], admins: [], courses: [], grades: [], attendance: [], announcements: [], overview: null,
};

interface DataState extends PortalData {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string;
  /** Reads the current records from the server. Nothing is kept in the browser. */
  load: () => Promise<void>;
  clear: () => void;
}

let latest = 0;

export const useDataStore = create<DataState>()((set, get) => ({
  ...EMPTY,
  status: 'idle',
  error: '',
  load: async () => {
    const mine = ++latest;
    if (get().status !== 'ready') set({ status: 'loading', error: '' });
    try {
      const data = await api.get<PortalData>('/portal/data');
      if (mine === latest) set({ ...data, status: 'ready', error: '' });
    } catch (error) {
      if (mine === latest) set({ status: 'error', error: (error as Error).message });
    }
  },
  clear: () => {
    latest++;
    set({ ...EMPTY, status: 'idle', error: '' });
  },
}));
