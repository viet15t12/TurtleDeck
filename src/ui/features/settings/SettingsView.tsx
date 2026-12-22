import { useEffect, useState } from 'react';
import {
  Archive,
  Calendar,
  FolderOpen,
  Palette,
  RotateCcw,
  Trash2,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Progress } from '@core/types';
import { clearProgress } from '@core/srs';
import { playSfx } from '../../../sfx.js';
import { getVoicesAsync, isSupported as isTtsSupported, speak } from '../../../tts.js';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { ThemePicker } from './ThemePicker';
import { useProgressStore } from '@/stores/useProgressStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { confirmAction } from '@/stores/useConfirmStore';
import { Button } from '@/components/ui/button';
import { api, isTauriRuntime } from '@/lib/api';
import { cn } from '@/lib/utils';

type SettingsSection = 'appearance' | 'srs' | 'audio' | 'storage' | 'reset';

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: typeof Palette }> = [
  { id: 'appearance', label: 'Giao diện', icon: Palette },
  { id: 'srs', label: 'Lịch học SRS', icon: Calendar },
  { id: 'audio', label: 'Âm thanh & Giọng đọc', icon: Volume2 },
  { id: 'storage', label: 'Thư viện & Sao lưu', icon: Archive },
  { id: 'reset', label: 'Đặt lại tiến trình', icon: Trash2 },
];

export function SettingsView() {
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const progress = useProgressStore((s) => s.progress);
  const saveProgress = useProgressStore((s) => s.saveProgress);
  const scanLibrary = useLibraryStore((s) => s.scanLibrary);

  const [section, setSection] = useState<SettingsSection>('appearance');
  const [newPerDay, setNewPerDay] = useState(String(settings.newCardsPerDay ?? 20));
  const [learnStepsText, setLearnStepsText] = useState(
    (settings.learnSteps || [1, 10]).join(', ')
  );
  const [libraryDir, setLibraryDir] = useState<string>('');
  const [backups, setBackups] = useState<Array<{ name: string; size?: number; mtime?: number }>>([]);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    setNewPerDay(String(settings.newCardsPerDay ?? 20));
    setLearnStepsText((settings.learnSteps || [1, 10]).join(', '));
  }, [settings.newCardsPerDay, settings.learnSteps]);

  useEffect(() => {
    if (isTtsSupported()) {
      void getVoicesAsync().then((v: SpeechSynthesisVoice[]) => setVoices(v || []));
    }
    if (isTauriRuntime()) {
      void api.getLibraryDir().then((dir) => setLibraryDir(dir || ''));
      void api.listBackups().then((list) => setBackups(Array.isArray(list) ? list : []));
    }
  }, []);

  const soundEnabled = settings.soundEffects !== false;
  const soundVolume = typeof settings.soundVolume === 'number' ? settings.soundVolume : 0.8;

  const saveSrsSettings = () => {
    const parsedNew = Math.max(0, Math.min(500, Math.floor(Number(newPerDay) || 20)));
    const parsedSteps = learnStepsText
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    const finalSteps = parsedSteps.length > 0 ? parsedSteps : [1, 10];
    void updateSettings({ newCardsPerDay: parsedNew, learnSteps: finalSteps });
    toast.success('Đã lưu cấu hình SRS');
  };

  const handlePickLibraryDir = async () => {
    if (!isTauriRuntime()) return;
    const picked = await api.pickLibraryDir();
    if (!picked) return;
    const res = await api.setLibraryDir(picked);
    if (res?.ok === false) {
      toast.error(res.error || 'Không đặt được thư mục thư viện');
      return;
    }
    setLibraryDir(picked);
    await scanLibrary();
    toast.success('Đã cập nhật thư mục thư viện');
  };

  const handleCreateBackup = async () => {
    if (!isTauriRuntime()) return;
    const res = await api.createBackup();
    if (res?.ok === false) {
      toast.error(res.error || 'Không tạo được bản sao lưu');
      return;
    }
    const list = await api.listBackups();
    setBackups(Array.isArray(list) ? list : []);
    toast.success('Đã tạo bản sao lưu tiến trình');
  };

  const handleRestoreBackup = async (name: string) => {
    if (!isTauriRuntime()) return;
    const ok = await confirmAction({
      title: 'Khôi phục bản sao lưu?',
      description: `Khôi phục tiến trình từ bản sao lưu "${name}"?\nTiến trình hiện tại sẽ được thay thế bằng bản sao lưu này.`,
      confirmLabel: 'Khôi phục',
      destructive: true,
    });
    if (!ok) return;
    const res = await api.restoreBackup(name);
    if (res?.ok === false) {
      toast.error(res.error || 'Không khôi phục được bản sao lưu');
      return;
    }
    await useProgressStore.getState().loadProgress();
    toast.success('Đã khôi phục tiến trình');
  };

  const handleResetAllProgress = async () => {
    const ok = await confirmAction({
      title: 'Đặt lại toàn bộ tiến trình?',
      description:
        'Bạn có chắc muốn đặt lại TOÀN BỘ tiến trình học (SRS, chuỗi ngày, ghi chú)?\nHành động này không thể hoàn tác.',
      confirmLabel: 'Đặt lại toàn bộ',
      destructive: true,
    });
    if (!ok) {
      return;
    }
    const cleared = clearProgress(progress) as unknown as Progress;
    await saveProgress({
      version: cleared.version ?? 1,
      cards: cleared.cards || {},
      meta: cleared.meta || {},
      log: Array.isArray(cleared.log) ? cleared.log : [],
    });
    toast.success('Đã đặt lại toàn bộ tiến trình học');
  };

  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col gap-6 p-6 md:flex-row md:items-start">
      {/* Left section menu */}
      <nav className="w-full shrink-0 space-y-0.5 md:w-[210px] select-none">
        {SECTIONS.map((s) => {
          const Icon = s.icon;
          const active = section === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={cn(
                'flex h-[32px] w-full items-center gap-2.5 rounded-[6px] px-2.5 text-[13px] cursor-pointer',
                active
                  ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]/60 hover:text-[var(--text-primary)]'
              )}
            >
              <Icon
                className={cn(
                  'h-[15px] w-[15px]',
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
                )}
                strokeWidth={1.6}
              />
              <span>{s.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right settings panel */}
      <div className="min-w-0 flex-1 space-y-4">
        {section === 'appearance' && (
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
            <div>
              <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">Giao diện</h3>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Tuỳ chỉnh chủ đề hiển thị cho toàn bộ ứng dụng.
              </p>
            </div>

            <ThemePicker />
          </div>
        )}

        {section === 'srs' && (
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
            <div>
              <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">Lịch học SRS</h3>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Cấu hình giới hạn thẻ mới mỗi ngày và các bước học ngắn hạn (phút).
              </p>
            </div>

            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                    Số thẻ mới mỗi ngày
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    Giới hạn số thẻ mới đưa vào phiên ôn SRS mỗi ngày.
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={newPerDay}
                  onChange={(e) => setNewPerDay(e.target.value)}
                  className="tabular-nums h-[32px] w-[96px] rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-right text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                    Các bước học (phút)
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    Cách nhau bởi dấu phẩy, ví dụ: 1, 10
                  </div>
                </div>
                <input
                  value={learnStepsText}
                  onChange={(e) => setLearnStepsText(e.target.value)}
                  className="tabular-nums h-[32px] w-[140px] rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-right text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                />
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-3">
                <div>
                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                    Trộn lựa chọn
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    Tự động trộn thứ tự lựa chọn A/B/C/D cho câu trắc nghiệm (single/multi) trong chế độ học SRS. Tự giữ nguyên với câu Đúng/Sai hoặc câu có giải thích nhắc chữ cái đáp án.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.shuffleChoices !== false}
                  onClick={() =>
                    void updateSettings({ shuffleChoices: !(settings.shuffleChoices !== false) })
                  }
                  className={cn(
                    'h-[22px] w-[38px] shrink-0 rounded-full p-0.5 transition-colors cursor-pointer',
                    settings.shuffleChoices !== false
                      ? 'bg-[var(--accent)]'
                      : 'bg-[var(--border-strong)]'
                  )}
                >
                  <span
                    className={cn(
                      'block h-[18px] w-[18px] rounded-full transition-transform',
                      settings.shuffleChoices !== false
                        ? 'translate-x-4 bg-[var(--accent-fg)]'
                        : 'bg-[var(--bg)]'
                    )}
                  />
                </button>
              </div>

              <div className="flex justify-end pt-2">
                <Button variant="primary" size="sm" onClick={saveSrsSettings}>
                  Lưu cấu hình SRS
                </Button>
              </div>
            </div>
          </div>
        )}

        {section === 'audio' && (
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
            <div>
              <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Âm thanh & Giọng đọc
              </h3>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Tuỳ chỉnh hiệu ứng âm thanh (SFX) và giọng đọc phát âm (TTS).
              </p>
            </div>

            <div className="space-y-4 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                    Hiệu ứng âm thanh (SFX)
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    Phát âm báo khi chọn đáp án, trả lời đúng/sai, hoàn thành.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void updateSettings({ soundEffects: !soundEnabled })}
                  className={cn(
                    'h-[22px] w-[38px] rounded-full p-0.5 transition-colors cursor-pointer',
                    soundEnabled ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                  )}
                >
                  <span
                    className={cn(
                      'block h-[18px] w-[18px] rounded-full transition-transform',
                      soundEnabled ? 'translate-x-4 bg-[var(--accent-fg)]' : 'bg-[var(--bg)]'
                    )}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-[13px] text-[var(--text-primary)]">
                  Âm lượng ({Math.round(soundVolume * 100)}%)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={soundVolume}
                    onChange={(e) =>
                      void updateSettings({ soundVolume: Number(e.target.value) })
                    }
                    className="w-[140px] accent-[var(--accent)]"
                  />
                  <Button variant="secondary" size="sm" onClick={() => playSfx('correct')}>
                    Nghe thử
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                <div>
                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                    Giọng đọc TTS mặc định
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    {voices.length} giọng đọc khả dụng trên hệ thống.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={settings.ttsVoiceName || ''}
                    onChange={(e) => void updateSettings({ ttsVoiceName: e.target.value })}
                    className="h-[30px] max-w-[220px] rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    <option value="">Tự động chọn tốt nhất</option>
                    {voices.slice(0, 40).map((v) => (
                      <option key={v.name} value={v.name}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      speak('Turtle Deck is ready for study.', 'en-US', {
                        voiceName: (settings.ttsVoiceName || null) as never,
                      })
                    }
                  >
                    Nghe thử
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {section === 'storage' && (
          <div className="space-y-4">
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                Thư mục thư viện
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="truncate font-mono text-[12px] text-[var(--text-secondary)] select-text">
                  {libraryDir || 'Chưa cấu hình (chỉ mở từ tệp lẻ)'}
                </span>
                <Button variant="secondary" size="sm" onClick={() => void handlePickLibraryDir()}>
                  <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Chọn thư mục…
                </Button>
              </div>
            </div>

            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                    Tự động kiểm tra cập nhật kho câu hỏi
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    Kiểm tra ngầm khi mở ứng dụng (cache 4 giờ) và hiển thị thông báo trên thanh bên.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoCheckCatalogUpdates !== false}
                  onChange={(e) => {
                    void updateSettings({ autoCheckCatalogUpdates: e.target.checked });
                    toast.success('Đã lưu cài đặt kiểm tra kho câu hỏi');
                  }}
                  className="h-4 w-4 accent-[var(--accent)] cursor-pointer"
                />
              </div>
            </div>

            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                    Sao lưu tiến trình
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    Tự động giữ 7 bản sao lưu gần nhất.
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void api.openBackupsFolder()}
                  >
                    Mở thư mục
                  </Button>
                  <Button variant="primary" size="sm" onClick={() => void handleCreateBackup()}>
                    Tạo sao lưu ngay
                  </Button>
                </div>
              </div>

              {backups.length > 0 && (
                <div className="divide-y divide-[var(--border-subtle)] rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  {backups.map((b) => (
                    <div
                      key={b.name}
                      className="flex h-[36px] items-center justify-between px-3 text-[12px]"
                    >
                      <span className="truncate font-mono text-[var(--text-primary)]">{b.name}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleRestoreBackup(b.name)}
                      >
                        <RotateCcw className="h-3 w-3" />
                        Khôi phục
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {section === 'reset' && (
          <div className="rounded-[8px] border border-[var(--danger)]/35 bg-[var(--bg-surface)] p-4 space-y-3">
            <div className="text-[14px] font-semibold text-[var(--danger)]">
              Vùng nguy hiểm — Đặt lại tiến trình
            </div>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Xoá toàn bộ lịch sử ôn tập SRS, chuỗi ngày, kỷ lục Match và ghi chú cá nhân. Các file
              bộ thẻ `.sdeck` sẽ không bị ảnh hưởng.
            </p>
            <Button variant="danger" size="sm" onClick={() => void handleResetAllProgress()}>
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
              Đặt lại toàn bộ tiến trình
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
