import { create } from 'zustand';
import { toast } from 'sonner';
import type {
  CatalogConflictReason,
  CatalogDeckItem,
  CatalogRepo,
  CatalogRepoError,
} from '@core/types';
import { api, isTauriRuntime } from '@/lib/api';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useFolderStore } from '@/stores/useFolderStore';

export interface PendingCatalogConflict {
  repoId: string;
  deckId: string;
  title: string;
  reason: CatalogConflictReason;
  localPath?: string | null;
}

export function deckSelectionKey(repoId: string, deckId: string): string {
  return `${repoId}::${deckId}`;
}

interface CatalogState {
  repos: CatalogRepo[];
  decks: CatalogDeckItem[];
  repoErrors: CatalogRepoError[];
  updateCount: number;
  loading: boolean;
  offline: boolean;
  loadedOnce: boolean;
  installingKeys: Record<string, boolean>;
  selectedKeys: Record<string, boolean>;
  pendingConflict: PendingCatalogConflict | null;

  loadRepos: () => Promise<void>;
  fetchAll: (forceRefresh?: boolean) => Promise<void>;
  checkUpdatesBackground: () => Promise<void>;
  addRepo: (url: string, name?: string) => Promise<{ ok: boolean; error?: string }>;
  removeRepo: (repoId: string) => Promise<void>;
  toggleRepo: (repoId: string, enabled: boolean) => Promise<void>;
  installDeck: (
    repoId: string,
    deckId: string,
    forceOverwrite?: boolean,
    opts?: { skipRefresh?: boolean }
  ) => Promise<boolean>;
  installSelected: () => Promise<void>;
  updateAll: () => Promise<void>;
  resolveConflict: (confirm: boolean) => Promise<void>;
  toggleSelect: (repoId: string, deckId: string) => void;
  clearSelection: () => void;
}

export const useCatalogStore = create<CatalogState>((set, get) => ({
  repos: [],
  decks: [],
  repoErrors: [],
  updateCount: 0,
  loading: false,
  offline: false,
  loadedOnce: false,
  installingKeys: {},
  selectedKeys: {},
  pendingConflict: null,

  loadRepos: async () => {
    if (!isTauriRuntime()) return;
    try {
      const repos = await api.catalogListRepos();
      if (Array.isArray(repos)) {
        set({ repos });
      }
    } catch {
      // ignore
    }
  },

  fetchAll: async (forceRefresh = false) => {
    if (!isTauriRuntime()) {
      set({ loading: false, loadedOnce: true });
      return;
    }
    set({ loading: true });
    try {
      const res = await api.catalogFetchAll(forceRefresh);
      if (res?.ok === false) {
        set({ loading: false, offline: true, loadedOnce: true });
        return;
      }
      if (res.offline) {
        // Giữ nguyên danh sách & badge đã tải trước đó khi làm mới lúc offline
        set({
          repos: Array.isArray(res.repos) && res.repos.length > 0 ? res.repos : get().repos,
          repoErrors: Array.isArray(res.repoErrors) ? res.repoErrors : [],
          offline: true,
          loading: false,
          loadedOnce: true,
        });
        return;
      }
      const nextDecks = Array.isArray(res.decks) ? res.decks : [];
      const validKeys = new Set(nextDecks.map((d) => deckSelectionKey(d.repoId, d.id)));
      const prunedSelected: Record<string, boolean> = {};
      for (const k of Object.keys(get().selectedKeys)) {
        if (validKeys.has(k)) prunedSelected[k] = true;
      }
      set({
        repos: Array.isArray(res.repos) ? res.repos : [],
        decks: nextDecks,
        repoErrors: Array.isArray(res.repoErrors) ? res.repoErrors : [],
        updateCount: typeof res.updateCount === 'number' ? res.updateCount : 0,
        offline: false,
        selectedKeys: prunedSelected,
        loading: false,
        loadedOnce: true,
      });
    } catch {
      set({ loading: false, offline: true, loadedOnce: true });
    }
  },

  checkUpdatesBackground: async () => {
    if (!isTauriRuntime()) return;
    try {
      const res = await api.catalogCheckUpdates();
      if (res && res.ok !== false && typeof res.updateCount === 'number') {
        set({ updateCount: res.updateCount });
      }
    } catch {
      // Bỏ qua êm khi offline, không hiện toast lỗi lúc khởi động
    }
  },

  addRepo: async (url, name) => {
    if (!isTauriRuntime()) {
      return { ok: false, error: 'Chỉ hỗ trợ trong ứng dụng TurtleDeck.' };
    }
    const res = await api.catalogAddRepo(url, name);
    if (!res || res.ok === false) {
      return { ok: false, error: res?.error || 'Không thể thêm kho câu hỏi.' };
    }
    toast.success(`Đã thêm kho "${res.repo?.name || url}" (${res.deckCount ?? 0} bộ thẻ)`);
    await get().fetchAll(true);
    return { ok: true };
  },

  removeRepo: async (repoId) => {
    if (!isTauriRuntime()) return;
    const res = await api.catalogRemoveRepo(repoId);
    if (!res || res.ok === false) {
      toast.error(res?.error || 'Không thể xóa kho câu hỏi');
      return;
    }
    toast.success('Đã xóa kho câu hỏi');
    await get().fetchAll(true);
  },

  toggleRepo: async (repoId, enabled) => {
    if (!isTauriRuntime()) return;
    const res = await api.catalogToggleRepo(repoId, enabled);
    if (!res || res.ok === false) {
      toast.error(res?.error || 'Không thể cập nhật trạng thái kho');
      return;
    }
    await get().fetchAll(false);
  },

  installDeck: async (repoId, deckId, forceOverwrite = false, opts) => {
    if (!isTauriRuntime()) return false;
    const key = deckSelectionKey(repoId, deckId);
    set((s) => ({ installingKeys: { ...s.installingKeys, [key]: true } }));
    try {
      const res = await api.catalogInstallDeck(repoId, deckId, forceOverwrite);
      if (res?.needsConfirm && res.reason) {
        const found = get().decks.find((d) => d.repoId === repoId && d.id === deckId);
        set({
          pendingConflict: {
            repoId,
            deckId,
            title: found?.title || deckId,
            reason: res.reason,
            localPath: res.localPath,
          },
        });
        return false;
      }
      if (!res || res.ok === false) {
        toast.error(res?.error || `Tải bộ thẻ "${deckId}" thất bại`);
        return false;
      }

      const found = get().decks.find((d) => d.repoId === repoId && d.id === deckId);
      const isUpd = found?.status === 'update_available';
      toast.success(
        isUpd
          ? `Đã cập nhật "${found?.title || deckId}"`
          : `Đã tải "${found?.title || deckId}"`
      );

      // Cập nhật lại danh sách chọn & thư viện
      set((s) => {
        const nextSel = { ...s.selectedKeys };
        delete nextSel[key];
        return { selectedKeys: nextSel };
      });
      if (!opts?.skipRefresh) {
        await Promise.all([
          get().fetchAll(false),
          useLibraryStore.getState().scanLibrary(),
          useFolderStore.getState().refreshAll(),
        ]);
      }
      return true;
    } finally {
      set((s) => {
        const next = { ...s.installingKeys };
        delete next[key];
        return { installingKeys: next };
      });
    }
  },

  installSelected: async () => {
    const { selectedKeys, decks, installDeck } = get();
    const targets = decks.filter((d) => selectedKeys[deckSelectionKey(d.repoId, d.id)]);
    let anyInstalled = false;
    for (const d of targets) {
      const ok = await installDeck(d.repoId, d.id, false, { skipRefresh: true });
      if (ok) anyInstalled = true;
      if (get().pendingConflict) break;
    }
    if (anyInstalled) {
      await Promise.all([
        get().fetchAll(false),
        useLibraryStore.getState().scanLibrary(),
        useFolderStore.getState().refreshAll(),
      ]);
    }
  },

  updateAll: async () => {
    const { decks, installDeck } = get();
    const targets = decks.filter((d) => d.status === 'update_available');
    let anyInstalled = false;
    for (const d of targets) {
      const ok = await installDeck(d.repoId, d.id, false, { skipRefresh: true });
      if (ok) anyInstalled = true;
      if (get().pendingConflict) break;
    }
    if (anyInstalled) {
      await Promise.all([
        get().fetchAll(false),
        useLibraryStore.getState().scanLibrary(),
        useFolderStore.getState().refreshAll(),
      ]);
    }
  },

  resolveConflict: async (confirm) => {
    const conflict = get().pendingConflict;
    set({ pendingConflict: null });
    if (confirm && conflict) {
      await get().installDeck(conflict.repoId, conflict.deckId, true);
    }
  },

  toggleSelect: (repoId, deckId) => {
    const key = deckSelectionKey(repoId, deckId);
    set((s) => {
      const next = { ...s.selectedKeys };
      if (next[key]) delete next[key];
      else next[key] = true;
      return { selectedKeys: next };
    });
  },

  clearSelection: () => set({ selectedKeys: {} }),
}));
