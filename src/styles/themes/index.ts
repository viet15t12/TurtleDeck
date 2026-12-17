// src/styles/themes/index.ts — Danh sách theme cho trang chọn theme và logic áp theme.

export type ThemeKind = 'light' | 'dark';
export type ThemeGroup = 'focus' | 'soft';
export interface ThemeInfo {
  id: string;
  name: string;
  group: ThemeGroup;
  kind: ThemeKind;
}

export const THEMES: ThemeInfo[] = [
  { id: 'light', name: 'Sáng', group: 'soft', kind: 'light' },
  { id: 'dark', name: 'Tối', group: 'soft', kind: 'dark' },
  { id: 'obsidian-hc', name: 'Obsidian HC', group: 'focus', kind: 'dark' },
  { id: 'paper-hc', name: 'Paper HC', group: 'focus', kind: 'light' },
  { id: 'amber-terminal', name: 'Amber Terminal', group: 'focus', kind: 'dark' },
  { id: 'signal-yellow', name: 'Signal Yellow', group: 'focus', kind: 'dark' },
  { id: 'sepia-paper', name: 'Sepia Paper', group: 'soft', kind: 'light' },
  { id: 'sakura-dawn', name: 'Sakura Dawn', group: 'soft', kind: 'light' },
  { id: 'lavender-haze', name: 'Lavender Haze', group: 'soft', kind: 'light' },
  { id: 'mint-paper', name: 'Mint Paper', group: 'soft', kind: 'light' },
  { id: 'eink-gray', name: 'E-ink Gray', group: 'soft', kind: 'light' },
  { id: 'nord-mist', name: 'Nord Mist', group: 'soft', kind: 'dark' },
  { id: 'forest-night', name: 'Forest Night', group: 'soft', kind: 'dark' },
  { id: 'ocean-dusk', name: 'Ocean Dusk', group: 'soft', kind: 'dark' },
  { id: 'mocha', name: 'Mocha', group: 'soft', kind: 'dark' },
  { id: 'slate-dim', name: 'Slate Dim', group: 'soft', kind: 'dark' },
];

export const GROUP_LABELS: Record<ThemeGroup, string> = {
  focus: 'Tập trung',
  soft: 'Dịu mắt',
};

export const DEFAULT_LIGHT_THEME = 'light';
export const DEFAULT_DARK_THEME = 'dark';

export function getTheme(id: string | undefined | null): ThemeInfo | undefined {
  return THEMES.find((t) => t.id === id);
}

export function isThemeId(id: unknown): id is string {
  return typeof id === 'string' && THEMES.some((t) => t.id === id);
}

/** Theme kế tiếp/trước đó trong danh sách (vòng tròn). */
export function stepTheme(currentId: string, delta: 1 | -1): string {
  const i = THEMES.findIndex((t) => t.id === currentId);
  const from = i < 0 ? 0 : i;
  return THEMES[(from + delta + THEMES.length) % THEMES.length].id;
}
