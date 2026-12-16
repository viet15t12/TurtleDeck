import { create } from 'zustand';
import { toast } from 'sonner';
import type { DeckKind, Entry, Progress } from '@core/types';
import { addItem, newDeck, newDeckId, newItemLike } from '@core/deckmodel';
import { clearProgress } from '@core/srs';
import { api, isTauriRuntime, type OpenDeckResult } from '@/lib/api';
import { fileName, samePath } from '@/lib/path';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useProgressStore } from '@/stores/useProgressStore';
import { useFolderStore } from '@/stores/useFolderStore';
import { useRouterStore } from '@/stores/useRouterStore';

let uidSeq = 0;

function createEntry(fields: Partial<Entry>): Entry {
  return {
    uid: ++uidSeq,
    path: fields.path ?? null,
    status: fields.status ?? 'ok',
    issues: fields.issues ?? [],
    ...fields,
  };
}

function mergeOpenResult(entries: Entry[], r: OpenDeckResult, targetUid?: number): {
  nextEntries: Entry[];
  entry: Entry;
  toClose: string[];
  warnMessage?: string;
} {
  const existing =
    (targetUid !== undefined ? entries.find((e) => e.uid === targetUid) : undefined) ??
    (r.path ? entries.find((e) => samePath(e.path, r.path)) : undefined);

  const fields: Partial<Entry> = r.ok
    ? {
        status: 'ok',
        path: r.path ?? existing?.path ?? null,
        deckKey: r.deckKey ?? existing?.deckKey,
        deckText: r.deckText,
        deck: r.deck,
        issues: r.issues || [],
        error: null,
        source: r.source ?? existing?.source,
        assetCount: r.assetCount,
        group: r.group ?? existing?.group,
        relPath: r.relPath ?? existing?.relPath,
      }
    : {
        status: r.missing ? 'missing' : 'error',
        path: r.path ?? existing?.path ?? null,
        deckKey: null,
        deck: null,
        issues: r.issues || [],
        error: r.error || 'Không mở được bộ thẻ.',
      };

  const toClose: string[] = [];
  let warnMessage: string | undefined;

  // Duplicate meta.id guard
  if (r.ok && fields.path && r.deck?.meta?.id) {
    const twin = entries.find(
      (e) =>
        e !== existing &&
        e.status === 'ok' &&
        !samePath(e.path, fields.path) &&
        e.path &&
        e.deck?.meta?.id === r.deck?.meta?.id
    );
    if (twin) {
      if (fields.deckKey) toClose.push(fields.deckKey);
      Object.assign(fields, {
        status: 'error',
        deckKey: null,
        deck: null,
        error: `Trùng mã bộ thẻ (meta.id "${r.deck.meta.id}") với "${fileName(twin.path)}" đang mở.`,
      });
      warnMessage = `"${fileName(fields.path)}" trùng mã bộ thẻ với "${fileName(twin.path)}" nên không được nạp.`;
    }
  }

  if (existing) {
    if (existing.deckKey && existing.deckKey !== fields.deckKey) {
      toClose.push(existing.deckKey);
    }
    const updated: Entry = { ...existing, ...fields };
    const nextEntries = entries
      .filter((e) => {
        if (e.uid === existing.uid) return true;
        if (existing.path && samePath(e.path, existing.path)) {
          if (e.deckKey) toClose.push(e.deckKey);
          return false;
        }
        return true;
      })
      .map((e) => (e.uid === existing.uid ? updated : e));

    return { nextEntries, entry: updated, toClose, warnMessage };
  }

  const created = createEntry(fields);
  return {
    nextEntries: [...entries, created],
    entry: created,
    toClose,
    warnMessage,
  };
}

export interface CreateDeckInput {
  title: string;
  kind: DeckKind;
  description?: string;
  lang?: string;
  folderId?: string | null;
}

interface LibraryState {
  entries: Entry[];
  isLoading: boolean;
  isInitialized: boolean;

  bootstrap: () => Promise<void>;
  scanLibrary: () => Promise<void>;
  openDecks: (filePath?: string | string[]) => Promise<void>;
  createNewDeck: (input: CreateDeckInput) => Promise<Entry | null>;
  importDeck: (kind?: string) => Promise<void>;
  importSdeck: (targetFolderId?: string | null) => Promise<void>;
  duplicateEntry: (uid: number) => Promise<void>;
  exportCopy: (uid: number) => Promise<void>;
  showInFolder: (uid: number) => Promise<void>;
  reloadEntry: (uid: number) => Promise<void>;
  removeEntry: (uid: number) => Promise<void>;
  persistDeckPaths: () => Promise<void>;
  subscribeWatcherEvents: () => () => void;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  entries: [],
  isLoading: false,
  isInitialized: false,

  persistDeckPaths: async () => {
    const decks = [...new Set(get().entries.map((e) => e.path).filter((p): p is string => Boolean(p)))];
    await useSettingsStore.getState().updateSettings({ decks });
  },

  bootstrap: async () => {
    if (get().isInitialized || get().isLoading) return;
    set({ isLoading: true });

    try {
      const [settings] = await Promise.all([
        useSettingsStore.getState().loadSettings(),
        useProgressStore.getState().loadProgress(),
      ]);

      if (!isTauriRuntime()) {
        set({ isLoading: false, isInitialized: true });
        return;
      }

      const paths = settings.decks || [];
      if (paths.length > 0) {
        const loadingEntries = paths.map((p) => createEntry({ path: p, status: 'loading' }));
        set({ entries: loadingEntries });

        const results = await api.openDecks(paths);
        let currentEntries = get().entries;
        const toCloseAll: string[] = [];

        if (Array.isArray(results)) {
          results.forEach((r, idx) => {
            const target = loadingEntries[idx];
            const merged = mergeOpenResult(currentEntries, r, target?.uid);
            currentEntries = merged.nextEntries;
            toCloseAll.push(...merged.toClose);
            if (merged.warnMessage) toast.warning(merged.warnMessage);
          });
        }

        toCloseAll.forEach((k) => api.closeDeck(k));
        set({ entries: currentEntries });

        const missing = currentEntries.filter((e) => e.status === 'missing');
        if (missing.length > 0) {
          toast.warning(
            `${missing.length} bộ thẻ không còn tồn tại: ${missing.map((e) => fileName(e.path)).join(', ')}.`
          );
        }
      }

      await get().scanLibrary();
      await useFolderStore.getState().refreshAll();
      api.notifyReady();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Không khởi động được thư viện: ${msg}`);
    } finally {
      set({ isLoading: false, isInitialized: true });
    }
  },

  scanLibrary: async () => {
    if (!isTauriRuntime()) return;
    const raw = await api.scanLibrary();
    if (!raw) return;

    const libFiles: OpenDeckResult[] = Array.isArray(raw) ? raw : raw.files || [];
    let currentEntries = [...get().entries];
    let updated = false;
    const toCloseAll: string[] = [];

    for (let i = 0; i < currentEntries.length; i++) {
      const entry = currentEntries[i];
      const match = libFiles.find((f) => samePath(f.path, entry.path));
      if (match) {
        currentEntries[i] = {
          ...entry,
          group: match.group,
          relPath: match.relPath,
          inLibrary: true,
        };
        if (entry.status === 'missing' && entry.path) {
          const [opened] = (await api.openDecks(entry.path)) || [];
          if (opened?.ok) {
            const merged = mergeOpenResult(currentEntries, opened, entry.uid);
            currentEntries = merged.nextEntries;
            toCloseAll.push(...merged.toClose);
            updated = true;
          }
        }
      } else if (entry.inLibrary) {
        currentEntries[i] = { ...entry, inLibrary: false };
      }
    }

    for (const f of libFiles) {
      const existing = currentEntries.find((e) => samePath(e.path, f.path));
      if (!existing && f.ok && f.deck) {
        const deckId = f.deck.meta?.id;
        const ghost = deckId
          ? currentEntries.find((e) => e.deck?.meta?.id === deckId)
          : undefined;
        const merged = mergeOpenResult(currentEntries, f, ghost?.uid);
        currentEntries = merged.nextEntries.map((e) =>
          e.uid === merged.entry.uid
            ? { ...e, group: f.group, relPath: f.relPath, inLibrary: true }
            : e
        );
        toCloseAll.push(...merged.toClose);
        updated = true;
      }
    }

    // Remove ghost 'missing' entries whose deckId or fileName now has an 'ok' entry
    currentEntries = currentEntries.filter((e) => {
      if (e.status !== 'missing') return true;
      const id = e.deck?.meta?.id;
      if (id && currentEntries.some((o) => o !== e && o.deck?.meta?.id === id && o.status === 'ok')) {
        return false;
      }
      const fname = fileName(e.path);
      if (currentEntries.some((o) => o !== e && fileName(o.path) === fname && o.status === 'ok')) {
        return false;
      }
      return true;
    });

    toCloseAll.forEach((k) => api.closeDeck(k));
    set({ entries: currentEntries });

    if (updated) {
      await get().persistDeckPaths();
    }
  },

  openDecks: async (filePath) => {
    if (!isTauriRuntime()) {
      toast.info('Chức năng mở file .sdeck cần chạy trong cửa sổ Tauri.');
      return;
    }
    const results = await api.openDecks(filePath);
    if (!Array.isArray(results) || results.length === 0) return;

    let currentEntries = get().entries;
    const toCloseAll: string[] = [];
    let openedCount = 0;

    for (const r of results) {
      const merged = mergeOpenResult(currentEntries, r);
      currentEntries = merged.nextEntries;
      toCloseAll.push(...merged.toClose);
      if (merged.warnMessage) toast.warning(merged.warnMessage);
      if (r.ok) openedCount++;
      else if (r.error) toast.error(r.error);
    }

    toCloseAll.forEach((k) => api.closeDeck(k));
    set({ entries: currentEntries });
    await get().persistDeckPaths();
    await useFolderStore.getState().refreshDeckLocations();

    if (openedCount > 0) {
      toast.success(`Đã mở ${openedCount} bộ thẻ`);
    }
  },

  createNewDeck: async ({ title, kind, description, lang, folderId }) => {
    const trimmed = title.trim();
    if (!trimmed) return null;

    if (!isTauriRuntime()) {
      toast.info('Tạo bộ thẻ mới cần chạy trong cửa sổ Tauri.');
      return null;
    }

    const r = await api.newDeck();
    if (!r?.ok || !r.deckKey) {
      toast.error(`Không tạo được bộ thẻ: ${r?.error || 'Lỗi không xác định'}`);
      return null;
    }

    let d = newDeck({ title: trimmed, kind, description: description?.trim() || undefined, lang: lang || 'vi' });
    const firstItem = newItemLike(d);
    d = addItem(d, firstItem);
    const deckText = JSON.stringify(d, null, 2);

    const saved = await api.saveDeck(r.deckKey, deckText, { saveAs: true });
    const merged = mergeOpenResult(get().entries, {
      ok: true,
      deckKey: r.deckKey,
      path: saved?.ok && saved.path ? saved.path : undefined,
      deckText,
      deck: d as unknown as Entry['deck'] & object,
      issues: [],
      assetCount: 0,
    });
    merged.toClose.forEach((k) => api.closeDeck(k));
    set({ entries: merged.nextEntries });

    if (saved?.ok && saved.path) {
      await get().persistDeckPaths();
      if (folderId && d.meta?.id) {
        await useFolderStore.getState().moveDeckToFolder(d.meta.id, folderId);
      }
      toast.success(`Đã tạo và lưu "${trimmed}"`);
    } else if (saved?.canceled) {
      toast.info(`Đã tạo bộ thẻ "${trimmed}" (chưa lưu thành file .sdeck).`);
    }

    useRouterStore.getState().navigate({ name: 'deck', uid: merged.entry.uid });
    return merged.entry;
  },

  importDeck: async (kind) => {
    if (!isTauriRuntime()) {
      toast.info('Chức năng nhập bộ thẻ cần chạy trong cửa sổ Tauri.');
      return;
    }
    const r = await api.importDeck(kind);
    if (!r) return;
    if (!r.ok || !r.deck) {
      toast.error(`Không nhập được "${fileName(r.source)}": ${r.error || 'Lỗi'}`);
      return;
    }

    const merged = mergeOpenResult(get().entries, { ...r, path: undefined });
    merged.toClose.forEach((k) => api.closeDeck(k));
    set({ entries: merged.nextEntries });

    toast.info(`Đã nhập "${r.deck.meta.title}" (${r.deck.items.length} mục). Chọn nơi lưu file .sdeck.`);

    if (merged.entry.deckKey && merged.entry.deckText) {
      const saved = await api.saveDeck(merged.entry.deckKey, merged.entry.deckText, { saveAs: true });
      if (saved?.ok && saved.path) {
        const updated = mergeOpenResult(
          get().entries,
          { ...saved, deckKey: merged.entry.deckKey, source: merged.entry.source },
          merged.entry.uid
        );
        set({ entries: updated.nextEntries });
        await get().persistDeckPaths();
        await useFolderStore.getState().refreshAll();
        toast.success(`Đã lưu "${fileName(saved.path)}"`);
      }
    }

    useRouterStore.getState().navigate({ name: 'deck', uid: merged.entry.uid });
  },

  importSdeck: async (targetFolderId = null) => {
    if (!isTauriRuntime()) {
      toast.info('Chức năng nhập .sdeck cần chạy trong cửa sổ Tauri.');
      return;
    }
    const res = await api.importSdeck(targetFolderId);
    if (res && res.ok === false) {
      toast.error(`Không nhập được file .sdeck: ${res.error || 'Lỗi'}`);
      return;
    }
    await get().scanLibrary();
    await useFolderStore.getState().refreshAll();
    if (res?.imported && res.imported > 0) {
      toast.success(`Đã nhập ${res.imported} bộ thẻ vào thư viện`);
    }
  },

  duplicateEntry: async (uid) => {
    const entry = get().entries.find((e) => e.uid === uid);
    if (!entry?.deck || !entry.deckKey || !isTauriRuntime()) return;

    const r = await api.duplicateDeck(entry.deckKey);
    if (!r?.ok || !r.deckKey) {
      toast.error(`Không nhân đôi được bộ thẻ: ${r?.error || 'Lỗi'}`);
      return;
    }

    const copyDeck = JSON.parse(JSON.stringify(entry.deck));
    const copyTitle = `${copyDeck.meta.title || 'Bộ thẻ'} (Bản sao)`;
    copyDeck.meta.id = newDeckId(copyTitle);
    copyDeck.meta.title = copyTitle;
    const copyText = JSON.stringify(copyDeck, null, 2);

    const saved = await api.saveDeck(r.deckKey, copyText, { saveAs: true });
    const merged = mergeOpenResult(get().entries, {
      ok: true,
      deckKey: r.deckKey,
      path: saved?.ok && saved.path ? saved.path : undefined,
      deckText: copyText,
      deck: copyDeck,
      issues: [],
      assetCount: r.assetCount || 0,
    });
    merged.toClose.forEach((k) => api.closeDeck(k));
    set({ entries: merged.nextEntries });

    if (saved?.ok && saved.path) {
      await get().persistDeckPaths();
    }
    toast.success(`Đã tạo bản sao "${copyTitle}"`);
    useRouterStore.getState().navigate({ name: 'deck', uid: merged.entry.uid });
  },

  exportCopy: async (uid) => {
    const entry = get().entries.find((e) => e.uid === uid);
    if (!entry?.path || !isTauriRuntime()) {
      toast.warning('Bộ thẻ chưa được lưu thành file .sdeck.');
      return;
    }
    const r = await api.exportCopy(entry.path);
    if (!r || r.canceled) return;
    if (!r.ok) {
      toast.error(`Không xuất được bản sao: ${r.error || 'Lỗi'}`);
      return;
    }
    toast.success(`Đã xuất bản sao tới "${fileName(r.path)}"`);
  },

  showInFolder: async (uid) => {
    const entry = get().entries.find((e) => e.uid === uid);
    if (!entry?.path || !isTauriRuntime()) return;
    const r = await api.showInFolder(entry.path);
    if (r && r.ok === false) {
      toast.warning(r.error || 'Không mở được thư mục chứa file.');
    }
  },

  reloadEntry: async (uid) => {
    const entry = get().entries.find((e) => e.uid === uid);
    if (!entry?.path || !isTauriRuntime()) return;
    const [res] = (await api.openDecks(entry.path)) || [];
    if (!res) return;
    const merged = mergeOpenResult(get().entries, res, entry.uid);
    merged.toClose.forEach((k) => api.closeDeck(k));
    set({ entries: merged.nextEntries });
  },

  removeEntry: async (uid) => {
    const entry = get().entries.find((e) => e.uid === uid);
    if (!entry) return;

    const title = entry.deck?.meta?.title || fileName(entry.path);
    const deckId = entry.deck?.meta?.id;

    if (deckId) {
      const currentProgress = useProgressStore.getState().progress;
      const cleared = clearProgress(currentProgress, deckId) as unknown as Progress;
      await useProgressStore.getState().saveProgress({
        version: cleared.version ?? 1,
        cards: cleared.cards || {},
        meta: cleared.meta || {},
        log: Array.isArray(cleared.log) ? cleared.log : [],
      });
    }

    if (isTauriRuntime()) {
      try {
        await api.deleteDeck({
          deckKey: entry.deckKey,
          deckId,
          filePath: entry.path,
          deleteFile: Boolean(entry.inLibrary),
        });
      } catch (err) {
        console.warn('[useLibraryStore] deleteDeck failed:', err);
      }
      if (entry.deckKey) {
        await api.closeDeck(entry.deckKey);
      }
    }

    set((s) => ({
      entries: s.entries.filter(
        (e) => e.uid !== uid && !(entry.path && samePath(e.path, entry.path))
      ),
    }));
    await get().persistDeckPaths();

    const route = useRouterStore.getState().route;
    if ('uid' in route && route.uid === uid) {
      useRouterStore.getState().goHome();
    }

    await useFolderStore.getState().refreshAll();
    toast.success(`Đã gỡ "${title}" và tiến trình học.`);
  },

  subscribeWatcherEvents: () => {
    if (!isTauriRuntime()) return () => {};

    const unsubs: Array<() => void> = [];

    unsubs.push(
      api.onOpenExternal(async ({ path: filePath }) => {
        if (!filePath) return;
        const existing = get().entries.find((e) => samePath(e.path, filePath));
        if (existing && existing.status === 'ok') {
          useRouterStore.getState().navigate({ name: 'deck', uid: existing.uid });
          return;
        }
        const [r] = (await api.openDecks(filePath)) || [];
        if (r?.ok) {
          const merged = mergeOpenResult(get().entries, r, existing?.uid);
          merged.toClose.forEach((k) => api.closeDeck(k));
          set({ entries: merged.nextEntries });
          await get().persistDeckPaths();
          useRouterStore.getState().navigate({ name: 'deck', uid: merged.entry.uid });
        } else {
          toast.error(`Không mở được "${fileName(filePath)}": ${r?.error || 'Lỗi'}`);
        }
      })
    );

    unsubs.push(
      api.onDeckChanged(async ({ deckKey, path: filePath }) => {
        const entry = get().entries.find(
          (e) => (deckKey && e.deckKey === deckKey) || samePath(e.path, filePath)
        );
        if (!entry) return;
        await get().reloadEntry(entry.uid);
        toast.info(`Đã nạp lại "${fileName(entry.path)}" do file thay đổi bên ngoài.`);
      })
    );

    unsubs.push(
      api.onWatchError(({ path: filePath, error }) => {
        set((s) => ({
          entries: s.entries.map((e) =>
            samePath(e.path, filePath)
              ? { ...e, status: 'error', error: error || 'Lỗi theo dõi file' }
              : e
          ),
        }));
        toast.warning(`Lỗi theo dõi "${fileName(filePath)}": ${error || 'Không rõ'}`);
      })
    );

    unsubs.push(
      api.onFileAdded(async ({ path: filePath, group }) => {
        if (!filePath) return;
        const existing = get().entries.find((e) => samePath(e.path, filePath));
        if (existing) {
          set((s) => ({
            entries: s.entries.map((e) =>
              e.uid === existing.uid ? { ...e, group, inLibrary: true } : e
            ),
          }));
          return;
        }
        const [r] = (await api.openDecks(filePath)) || [];
        if (r?.ok) {
          const merged = mergeOpenResult(get().entries, { ...r, group });
          merged.toClose.forEach((k) => api.closeDeck(k));
          set({
            entries: merged.nextEntries.map((e) =>
              e.uid === merged.entry.uid ? { ...e, group, inLibrary: true } : e
            ),
          });
          await get().persistDeckPaths();
          await useFolderStore.getState().refreshDeckLocations();
        }
      })
    );

    unsubs.push(
      api.onFileRemoved(async ({ path: filePath, deckId }) => {
        const before = get().entries.length;
        set((s) => ({
          entries: s.entries.filter(
            (e) => !((deckId && e.deck?.meta?.id === deckId) || samePath(e.path, filePath))
          ),
        }));
        if (get().entries.length !== before) {
          await get().persistDeckPaths();
          await useFolderStore.getState().refreshDeckLocations();
        }
      })
    );

    const refreshFoldersAndLocs = () => {
      useFolderStore.getState().refreshAll();
    };

    unsubs.push(api.onFolderChanged(refreshFoldersAndLocs));
    unsubs.push(api.onDeckMoved(refreshFoldersAndLocs));
    unsubs.push(api.onDeckLinked(refreshFoldersAndLocs));
    unsubs.push(api.onDeckUnlinked(refreshFoldersAndLocs));

    return () => {
      unsubs.forEach((fn) => fn());
    };
  },
}));

