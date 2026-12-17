import { useState } from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { cn } from '@/lib/utils';
import {
  GROUP_LABELS,
  THEMES,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  getTheme,
  type ThemeGroup,
  type ThemeInfo,
  type ThemeKind,
} from '../../../styles/themes';

type KindFilter = 'all' | ThemeKind;

const FILTERS: Array<{ id: KindFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'light', label: 'Sáng' },
  { id: 'dark', label: 'Tối' },
];

const GROUP_HINTS: Record<ThemeGroup, string> = {
  focus: 'Tương phản cao, chữ rõ — hợp học nhanh, ban ngày hoặc cần độ rõ cao.',
  soft: 'Tương phản vừa, tông dịu — giảm chói, hợp học lâu và buổi tối.',
};

/** Mini-preview vẽ bằng chính token của theme (data-theme đặt ngay trên thẻ). */
function ThemePreview({ id }: { id: string }) {
  return (
    <div
      data-theme={id}
      aria-hidden
      className="flex h-[74px] overflow-hidden rounded-[5px] border"
      style={{ background: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--text)' }}
    >
      <div className="w-[22%]" style={{ background: 'var(--bg-sidebar)', borderRight: '1px solid var(--border)' }} />
      <div className="flex min-w-0 flex-1 flex-col justify-between p-2">
        <div className="truncate text-[11px] font-medium leading-tight" style={{ color: 'var(--text)' }}>
          Aa — Câu hỏi
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className="rounded-[3px] px-1.5 py-[1px] text-[9px] font-semibold"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            Kiểm tra
          </span>
          <span className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
            68 thẻ
          </span>
        </div>
        <div className="h-1 w-full overflow-hidden rounded-full" style={{ background: 'var(--border)' }}>
          <div className="h-full w-[62%]" style={{ background: 'var(--accent)' }} />
        </div>
      </div>
    </div>
  );
}

function ThemeCard({
  theme,
  active,
  onPick,
}: {
  theme: ThemeInfo;
  active: boolean;
  onPick: () => void;
}) {
  const KindIcon = theme.kind === 'dark' ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={active}
      className={cn(
        'group cursor-pointer rounded-[8px] border p-2 text-left',
        active
          ? 'border-[var(--accent)] bg-[var(--bg-surface-hover)]'
          : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]'
      )}
    >
      <ThemePreview id={theme.id} />
      <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
        <span className="truncate text-[12px] font-medium text-[var(--text-primary)]">{theme.name}</span>
        <span className="flex items-center gap-1 text-[var(--text-secondary)]">
          <KindIcon className="h-3 w-3" strokeWidth={1.6} />
          {active && <Check className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2} />}
        </span>
      </div>
    </button>
  );
}

export function ThemePicker() {
  const settings = useSettingsStore((s) => s.settings);
  const resolvedThemeId = useSettingsStore((s) => s.resolvedThemeId);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const [filter, setFilter] = useState<KindFilter>('all');

  const isSystem = settings.theme === 'system';
  const lightPair = settings.systemLightTheme ?? DEFAULT_LIGHT_THEME;
  const darkPair = settings.systemDarkTheme ?? DEFAULT_DARK_THEME;

  const isActive = (t: ThemeInfo) =>
    isSystem ? t.id === lightPair || t.id === darkPair : t.id === resolvedThemeId;

  const pick = (t: ThemeInfo) => {
    if (isSystem) {
      void updateSettings(
        t.kind === 'light' ? { systemLightTheme: t.id } : { systemDarkTheme: t.id }
      );
    } else {
      void setTheme(t.id);
    }
  };

  const setSystemMode = (on: boolean) => {
    if (on) {
      void updateSettings({
        theme: 'system',
        systemLightTheme: getTheme(resolvedThemeId)?.kind === 'light' ? resolvedThemeId : lightPair,
        systemDarkTheme: getTheme(resolvedThemeId)?.kind === 'dark' ? resolvedThemeId : darkPair,
      });
    } else {
      void setTheme(resolvedThemeId);
    }
  };

  const visible = THEMES.filter((t) => filter === 'all' || t.kind === filter);
  const groups: ThemeGroup[] = ['focus', 'soft'];

  return (
    <div className="space-y-5 border-t border-[var(--border-subtle)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[13px] font-medium text-[var(--text-primary)]">Chủ đề màu</div>
          <div className="text-[12px] text-[var(--text-secondary)]">
            Bấm vào thẻ để áp dụng ngay. Chuyển nhanh: Ctrl+Shift+] / Ctrl+Shift+[
          </div>
        </div>
        <div
          role="group"
          aria-label="Lọc theo nền"
          className="flex items-center gap-1 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
        >
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'h-[26px] cursor-pointer rounded-[5px] px-2.5 text-[12px]',
                filter === f.id
                  ? 'bg-[var(--bg-surface-hover)] font-medium text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 text-[12px] text-[var(--text-secondary)]">
        <input
          type="checkbox"
          className="mt-0.5 cursor-pointer accent-[var(--accent)]"
          checked={isSystem}
          onChange={(e) => setSystemMode(e.target.checked)}
        />
        <span>
          <span className="font-medium text-[var(--text-primary)]">Theo hệ thống</span> — dùng 1 theme sáng và 1
          theme tối, tự đổi theo hệ điều hành.
          {isSystem && (
            <span className="mt-1 block">
              Sáng: <b className="text-[var(--text-primary)]">{getTheme(lightPair)?.name}</b> · Tối:{' '}
              <b className="text-[var(--text-primary)]">{getTheme(darkPair)?.name}</b>. Bấm thẻ để đổi theme
              tương ứng với nền của thẻ.
            </span>
          )}
        </span>
      </label>

      {groups.map((g) => {
        const list = visible.filter((t) => t.group === g);
        if (list.length === 0) return null;
        return (
          <section key={g} className="space-y-2">
            <div>
              <h4 className="text-[13px] font-semibold text-[var(--text-primary)]">{GROUP_LABELS[g]}</h4>
              <p className="text-[12px] text-[var(--text-secondary)]">{GROUP_HINTS[g]}</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
              {list.map((t) => (
                <ThemeCard key={t.id} theme={t} active={isActive(t)} onPick={() => pick(t)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
