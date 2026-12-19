import { useEffect } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { HomeView } from '@/features/home/HomeView';
import { DeckOverview } from '@/features/deck/DeckOverview';
import { StudySession } from '@/features/session/StudySession';
import { LearnView } from '@/features/learn/LearnView';
import { MatchView } from '@/features/match/MatchView';
import { ExamView } from '@/features/exam/ExamView';
import { DeckEditor } from '@/features/editor/DeckEditor';
import { StatsView } from '@/features/stats/StatsView';
import { SettingsView } from '@/features/settings/SettingsView';
import { DownloadView } from '@/features/download/DownloadView';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useRouterStore } from '@/stores/useRouterStore';
import { useCatalogStore } from '@/stores/useCatalogStore';

export function App() {
  const route = useRouterStore((s) => s.route);
  const bootstrap = useLibraryStore((s) => s.bootstrap);
  const subscribeWatcherEvents = useLibraryStore((s) => s.subscribeWatcherEvents);
  const checkUpdatesBackground = useCatalogStore((s) => s.checkUpdatesBackground);

  useEffect(() => {
    const unsub = subscribeWatcherEvents();
    void bootstrap();
    void checkUpdatesBackground();
    return unsub;
  }, [bootstrap, subscribeWatcherEvents, checkUpdatesBackground]);

  return (
    <AppShell>
      {route.name === 'home' && <HomeView />}
      {route.name === 'deck' && <DeckOverview uid={route.uid} />}
      {route.name === 'session' && <StudySession uid={route.uid} config={route.config} />}
      {route.name === 'learn' && <LearnView uid={route.uid} config={route.config} />}
      {route.name === 'match' && <MatchView uid={route.uid} config={route.config} />}
      {route.name === 'exam' && <ExamView uid={route.uid} config={route.config} />}
      {route.name === 'editor' && <DeckEditor uid={route.uid} />}
      {route.name === 'download' && <DownloadView />}
      {route.name === 'settings' && <SettingsView />}
      {route.name === 'stats' && <StatsView />}
    </AppShell>
  );
}

export default App;
