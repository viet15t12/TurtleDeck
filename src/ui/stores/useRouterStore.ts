import { create } from 'zustand';
import type { DeckKind, SessionConfig } from '@core/types';

export type AppRoute =
  | { name: 'home'; view: 'all' | 'today'; folderId: string | null }
  | { name: 'deck'; uid: number }
  | { name: 'download' }
  | { name: 'stats' }
  | { name: 'settings' }
  | { name: 'editor'; uid: number; itemId?: string | null }
  | { name: 'session'; uid: number; config?: SessionConfig }
  | { name: 'learn'; uid: number; config?: SessionConfig }
  | { name: 'match'; uid: number; config?: SessionConfig }
  | { name: 'exam'; uid: number; config?: SessionConfig };

export type HomeViewMode = 'list' | 'grid';
export type HomeKindFilter = 'all' | DeckKind;

interface RouterState {
  route: AppRoute;
  history: AppRoute[];
  historyIndex: number;
  sidebarCollapsed: boolean;
  commandOpen: boolean;
  newDeckModalOpen: boolean;
  homeViewMode: HomeViewMode;
  homeKindFilter: HomeKindFilter;

  navigate: (route: AppRoute) => void;
  goHome: (opts?: { view?: 'all' | 'today'; folderId?: string | null }) => void;
  goBack: () => void;
  goForward: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setCommandOpen: (open: boolean) => void;
  toggleCommand: () => void;
  setNewDeckModalOpen: (open: boolean) => void;
  setHomeViewMode: (mode: HomeViewMode) => void;
  setHomeKindFilter: (filter: HomeKindFilter) => void;
}

const INITIAL_ROUTE: AppRoute = { name: 'home', view: 'all', folderId: null };

function sameRoute(a: AppRoute, b: AppRoute): boolean {
  if (a.name !== b.name) return false;
  if (a.name === 'home' && b.name === 'home') {
    return a.view === b.view && a.folderId === b.folderId;
  }
  if ('uid' in a && 'uid' in b) {
    return a.uid === b.uid;
  }
  return true;
}

export const useRouterStore = create<RouterState>((set, get) => ({
  route: INITIAL_ROUTE,
  history: [INITIAL_ROUTE],
  historyIndex: 0,
  sidebarCollapsed: false,
  commandOpen: false,
  newDeckModalOpen: false,
  homeViewMode: 'list',
  homeKindFilter: 'all',

  navigate: (next) => {
    const { route, history, historyIndex } = get();
    if (sameRoute(route, next) && !('config' in next && next.config)) return;
    const trimmed = history.slice(0, historyIndex + 1);
    const updated = [...trimmed, next];
    set({
      route: next,
      history: updated,
      historyIndex: updated.length - 1,
    });
  },

  goHome: (opts) => {
    get().navigate({
      name: 'home',
      view: opts?.view ?? 'all',
      folderId: opts?.folderId ?? null,
    });
  },

  goBack: () => {
    const { history, historyIndex } = get();
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    set({ route: history[nextIdx], historyIndex: nextIdx });
  },

  goForward: () => {
    const { history, historyIndex } = get();
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    set({ route: history[nextIdx], historyIndex: nextIdx });
  },

  canGoBack: () => get().historyIndex > 0,
  canGoForward: () => get().historyIndex < get().history.length - 1,

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  setCommandOpen: (open) => set({ commandOpen: open }),
  toggleCommand: () => set((s) => ({ commandOpen: !s.commandOpen })),
  setNewDeckModalOpen: (open) => set({ newDeckModalOpen: open }),
  setHomeViewMode: (mode) => set({ homeViewMode: mode }),
  setHomeKindFilter: (filter) => set({ homeKindFilter: filter }),
}));
