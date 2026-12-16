import { create } from 'zustand';
import { toast } from 'sonner';
import type { Settings } from '@core/types';
import { DEFAULT_NEW_CARDS_PER_DAY } from '@core/planner';
import { DEFAULT_LEARN_STEPS, setLearnSteps } from '@core/srs';
import { configureSfx } from '../../sfx.js';
import { api, isTauriRuntime } from '@/lib/api';

export type ThemeMode = 'dark' | 'light' | 'system';

const THEME_STORAGE_KEY = 'studyapp_theme';

function resolveTheme(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function applyDomTheme(mode: ThemeMode): 'dark' | 'light' {
  const resolved = resolveTheme(mode);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.classList.toggle('dark', resolved === 'dark');
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
  return resolved;
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'system') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

interface SettingsState {
  settings: Settings;
  resolvedTheme: 'dark' | 'light';
  isLoaded: boolean;

  loadSettings: () => Promise<Settings>;
  updateSettings: (partial: Partial<Settings>) => Promise<void>;
  setTheme: (mode: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const initialTheme = getInitialTheme();

const DEFAULT_SETTINGS: Settings = {
  version: 1,
  decks: [],
  newCardsPerDay: DEFAULT_NEW_CARDS_PER_DAY,
  learnSteps: [...DEFAULT_LEARN_STEPS],
  soundEffects: true,
  soundVolume: 0.8,
  theme: initialTheme,
};

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  resolvedTheme: resolveTheme(initialTheme),
  isLoaded: false,

  loadSettings: async () => {
    if (!isTauriRuntime()) {
      const resolved = applyDomTheme(get().settings.theme ?? 'dark');
      set({ isLoaded: true, resolvedTheme: resolved });
      return get().settings;
    }

    const loaded = await api.loadSettings();
    const merged: Settings = {
      ...DEFAULT_SETTINGS,
      ...(loaded && typeof loaded === 'object' ? loaded : {}),
    };

    const themeMode: ThemeMode =
      merged.theme === 'light' || merged.theme === 'dark' || merged.theme === 'system'
        ? merged.theme
        : initialTheme;
    merged.theme = themeMode;

    const resolved = applyDomTheme(themeMode);
    setLearnSteps(merged.learnSteps);
    configureSfx({
      enabled: merged.soundEffects !== false,
      volume: typeof merged.soundVolume === 'number' ? merged.soundVolume : 0.8,
    });

    set({ settings: merged, resolvedTheme: resolved, isLoaded: true });
    return merged;
  },

  updateSettings: async (partial) => {
    const prev = get().settings;
    const next: Settings = { ...prev, ...partial };
    const themeMode: ThemeMode = next.theme ?? 'dark';
    const resolved = applyDomTheme(themeMode);

    if (partial.learnSteps) setLearnSteps(next.learnSteps);
    if ('soundEffects' in partial || 'soundVolume' in partial) {
      configureSfx({
        enabled: next.soundEffects !== false,
        volume: typeof next.soundVolume === 'number' ? next.soundVolume : 0.8,
      });
    }

    set({ settings: next, resolvedTheme: resolved });

    if (!isTauriRuntime()) return;
    const res = await api.saveSettings(partial);
    if (res && res.ok === false) {
      toast.error(`Không lưu được cài đặt: ${res.error || 'Lỗi không xác định'}`);
    } else if (res?.settings) {
      set({ settings: { ...next, ...res.settings } });
    }
  },

  setTheme: async (mode) => {
    await get().updateSettings({ theme: mode });
  },

  toggleTheme: async () => {
    const next: ThemeMode = get().resolvedTheme === 'dark' ? 'light' : 'dark';
    await get().setTheme(next);
  },
}));

