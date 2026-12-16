import { useEffect } from 'react';
import { ArrowLeft, Moon, Sun, Monitor } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { HomeView } from '@/features/home/HomeView';
import { DeckOverview } from '@/features/deck/DeckOverview';
import { StudySession } from '@/features/session/StudySession';
import { LearnView } from '@/features/learn/LearnView';
import { MatchView } from '@/features/match/MatchView';
import { ExamView } from '@/features/exam/ExamView';
import { Button } from '@/components/ui/button';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useRouterStore } from '@/stores/useRouterStore';
import { useSettingsStore, type ThemeMode } from '@/stores/useSettingsStore';

function SettingsPreviewView() {
  const theme = useSettingsStore((s) => s.settings.theme ?? 'dark');
  const setTheme = useSettingsStore((s) => s.setTheme);

  const modes: Array<{ id: ThemeMode; label: string; icon: typeof Moon }> = [
    { id: 'dark', label: 'Tối (Linear)', icon: Moon },
    { id: 'light', label: 'Sáng', icon: Sun },
    { id: 'system', label: 'Hệ thống', icon: Monitor },
  ];

  return (
    <div className="mx-auto max-w-[680px] p-6 space-y-5">
      <div>
        <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">Giao diện</h2>
        <p className="text-[12.5px] text-[var(--text-secondary)]">
          Chọn chế độ hiển thị cho Turtle Deck.
        </p>
      </div>

      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[13px] font-medium text-[var(--text-primary)]">Chủ đề màu</div>
            <div className="text-[12px] text-[var(--text-secondary)]">
              Đồng bộ tức thì toàn bộ ứng dụng và lưu vào cài đặt.
            </div>
          </div>
          <div className="flex items-center gap-1 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
            {modes.map((m) => {
              const Icon = m.icon;
              const active = theme === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void setTheme(m.id)}
                  className={`flex h-[26px] items-center gap-1.5 rounded-[5px] px-2.5 text-[12px] cursor-pointer ${
                    active
                      ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-[13px] w-[13px]" strokeWidth={1.6} />
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const route = useRouterStore((s) => s.route);
  const navigate = useRouterStore((s) => s.navigate);
  const bootstrap = useLibraryStore((s) => s.bootstrap);
  const subscribeWatcherEvents = useLibraryStore((s) => s.subscribeWatcherEvents);

  useEffect(() => {
    const unsub = subscribeWatcherEvents();
    void bootstrap();
    return unsub;
  }, [bootstrap, subscribeWatcherEvents]);

  return (
    <AppShell>
      {route.name === 'home' && <HomeView />}
      {route.name === 'deck' && <DeckOverview uid={route.uid} />}
      {route.name === 'session' && <StudySession uid={route.uid} config={route.config} />}
      {route.name === 'learn' && <LearnView uid={route.uid} config={route.config} />}
      {route.name === 'match' && <MatchView uid={route.uid} config={route.config} />}
      {route.name === 'exam' && <ExamView uid={route.uid} config={route.config} />}
      {route.name === 'settings' && <SettingsPreviewView />}
      {route.name === 'stats' && (
        <div className="mx-auto max-w-[680px] p-6">
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-[13px] text-[var(--text-secondary)]">
            Màn hình Thống kê (KPI, Heatmap 90 ngày, Leeches) sẽ được hoàn thiện ở Chặng 5.
          </div>
        </div>
      )}
      {route.name === 'editor' && (
        <div className="mx-auto max-w-[640px] p-8">
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
            <div className="text-[14px] font-medium text-[var(--text-primary)]">
              Trình soạn thảo Deck Editor Pro
            </div>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Chế độ soạn thảo 3 cột & CodeMirror 6 JSON sẽ được hoàn thiện ở <strong>Chặng 4: Editor Pro</strong>.
            </p>
            <Button variant="secondary" size="sm" onClick={() => navigate({ name: 'deck', uid: route.uid })}>
              <ArrowLeft className="h-[13.5px] w-[13.5px]" strokeWidth={1.6} />
              Quay lại bộ thẻ
            </Button>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default App;
