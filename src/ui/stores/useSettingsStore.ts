import { create } from 'zustand';
import { toast } from 'sonner';
import type { Settings } from '@core/types';
import { DEFAULT_NEW_CARDS_PER_DAY } from '@core/planner';
import { DEFAULT_LEARN_STEPS, setLearnSteps } from '@core/srs';
import { configureSfx } from '../../sfx.js';
import { api, isTauriRuntime } from '@/lib/api';
import {
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  getTheme,
  isThemeId,
  stepTheme,
  type ThemeKind,
} from '../../styles/themes';

export type ThemeMode = string; // id theme (xem src/styles/themes) hoặc 'system'

const THEME_STORAGE_KEY = 'studyapp_theme';
const THEME_LIGHT_KEY = 'studyapp_theme_light';
const THEME_DARK_KEY = 'studyapp_theme_dark';

interface ThemePair {
  light: string;
  dark: string;
}

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : true;
}

function sanitizeMode(mode: unknown, fallback: ThemeMode = 'dark'): ThemeMode {
  return mode === 'system' || isThemeId(mode) ? (mode as string) : fallback;
}

function sanitizePair(light: unknown, dark: unknown): ThemePair {
  const l = isThemeId(light) && getTheme(light)?.kind === 'light' ? light : DEFAULT_LIGHT_THEME;
  const d = isThemeId(dark) && getTheme(dark)?.kind === 'dark' ? dark : DEFAULT_DARK_THEME;
  return { light: l, dark: d };
}

/** Id theme thực sự được áp dụng cho một chế độ. */
export function resolveThemeId(mode: ThemeMode, pair: ThemePair): string {
  if (mode === 'system') return systemPrefersDark() ? pair.dark : pair.light;
  return sanitizeMode(mode);
}

export function applyDomTheme(mode: ThemeMode, pair: ThemePair): { id: string; kind: ThemeKind } {
  const id = resolveThemeId(mode, pair);
  const kind: ThemeKind = getTheme(id)?.kind ?? 'dark';
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', id);
    document.documentElement.classList.toggle('dark', kind === 'dark');
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
    localStorage.setItem(THEME_LIGHT_KEY, pair.light);
    localStorage.setItem(THEME_DARK_KEY, pair.dark);
  } catch {
    // ignore storage errors
  }
  return { id, kind };
}

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function getInitialTheme(): { mode: ThemeMode; pair: ThemePair } {
  return {
    mode: sanitizeMode(readStored(THEME_STORAGE_KEY)),
    pair: sanitizePair(readStored(THEME_LIGHT_KEY), readStored(THEME_DARK_KEY)),
  };
}

function pairOf(s: Settings): ThemePair {
  return sanitizePair(s.systemLightTheme, s.systemDarkTheme);
}

interface SettingsState {
  settings: Settings;
  resolvedTheme: ThemeKind;
  resolvedThemeId: string;
  isLoaded: boolean;

  loadSettings: () => Promise<Settings>;
  updateSettings: (partial: Partial<Settings>) => Promise<void>;
  setTheme: (mode: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
  cycleTheme: (delta: 1 | -1) => Promise<void>;
}

const initial = getInitialTheme();

const DEFAULT_SETTINGS: Settings = {
  version: 1,
  decks: [],
  newCardsPerDay: DEFAULT_NEW_CARDS_PER_DAY,
  learnSteps: [...DEFAULT_LEARN_STEPS],
  shuffleChoices: true,
  soundEffects: true,
  soundVolume: 0.8,
  theme: initial.mode,
  systemLightTheme: initial.pair.light,
  systemDarkTheme: initial.pair.dark,
};

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  resolvedTheme: getTheme(resolveThemeId(initial.mode, initial.pair))?.kind ?? 'dark',
  resolvedThemeId: resolveThemeId(initial.mode, initial.pair),
  isLoaded: false,

  loadSettings: async () => {
    if (!isTauriRuntime()) {
      const cur = get().settings;
      const r = applyDomTheme(sanitizeMode(cur.theme), pairOf(cur));
      set({ isLoaded: true, resolvedTheme: r.kind, resolvedThemeId: r.id });
      return get().settings;
    }

    const loaded = await api.loadSettings();
    const merged: Settings = {
      ...DEFAULT_SETTINGS,
      ...(loaded && typeof loaded === 'object' ? loaded : {}),
    };

    // localStorage là nguồn đọc cho theme-init; settings.json là bản đồng bộ lâu dài.
    // Nếu settings chưa có theme (lần đầu), giữ lựa chọn trong localStorage.
    const hasStoredTheme = !!loaded && typeof loaded === 'object' && 'theme' in loaded;
    merged.theme = sanitizeMode(hasStoredTheme ? merged.theme : initial.mode);
    const pair = hasStoredTheme
      ? sanitizePair(merged.systemLightTheme, merged.systemDarkTheme)
      : initial.pair;
    merged.systemLightTheme = pair.light;
    merged.systemDarkTheme = pair.dark;

    const resolved = applyDomTheme(merged.theme, pair);
    setLearnSteps(merged.learnSteps);
    configureSfx({
      enabled: merged.soundEffects !== false,
      volume: typeof merged.soundVolume === 'number' ? merged.soundVolume : 0.8,
    });

    set({
      settings: merged,
      resolvedTheme: resolved.kind,
      resolvedThemeId: resolved.id,
      isLoaded: true,
    });
    return merged;
  },

  updateSettings: async (partial) => {
    const prev = get().settings;
    const next: Settings = { ...prev, ...partial };
    next.theme = sanitizeMode(next.theme);
    const resolved = applyDomTheme(next.theme, pairOf(next));

    if (partial.learnSteps) setLearnSteps(next.learnSteps);
    if ('soundEffects' in partial || 'soundVolume' in partial) {
      configureSfx({
        enabled: next.soundEffects !== false,
        volume: typeof next.soundVolume === 'number' ? next.soundVolume : 0.8,
      });
    }

    set({ settings: next, resolvedTheme: resolved.kind, resolvedThemeId: resolved.id });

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
    const { settings, resolvedTheme } = get();
    const pair = pairOf(settings);
    await get().setTheme(resolvedTheme === 'dark' ? pair.light : pair.dark);
  },

  cycleTheme: async (delta) => {
    await get().setTheme(stepTheme(get().resolvedThemeId, delta));
  },
}));

// Chế độ "Theo hệ thống": áp lại theme khi hệ điều hành đổi sáng/tối.
if (typeof window !== 'undefined' && window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const { settings } = useSettingsStore.getState();
    if (settings.theme !== 'system') return;
    const r = applyDomTheme('system', pairOf(settings));
    useSettingsStore.setState({ resolvedTheme: r.kind, resolvedThemeId: r.id });
  });
}
