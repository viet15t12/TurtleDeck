import { create } from 'zustand';
import { toast } from 'sonner';
import type { DeckLocation, Folder } from '@core/types';
import { api, isTauriRuntime } from '@/lib/api';

function normalizeFolderId(id?: string | null): string | null {
  if (id === undefined || id === null) return null;
  const s = String(id).trim();
  if (!s || s === 'all' || s === 'root') return null;
  return s;
}

function flattenTree(nodes: Folder[], depth = 0, parentPath = ''): Folder[] {
  const result: Folder[] = [];
  for (const node of nodes) {
    const path = parentPath ? `${parentPath}/${node.name}` : node.name;
    const normalized: Folder = {
      ...node,
      parentId: normalizeFolderId(node.parentId),
      depth,
      path,
    };
    result.push(normalized);
    if (Array.isArray(node.children) && node.children.length > 0) {
      result.push(...flattenTree(node.children, depth + 1, path));
    }
  }
  return result;
}

function buildDeckIdsByFolder(
  flatFolders: Folder[],
  locations: DeckLocation[]
): Map<string | null, Set<string>> {
  const map = new Map<string | null, Set<string>>();
  map.set(null, new Set());
  for (const f of flatFolders) {
    map.set(f.id, new Set());
  }
  for (const loc of locations) {
    if (!loc?.deckId) continue;
    const folderId = normalizeFolderId(loc.folderId);
    if (!map.has(folderId)) {
      map.set(folderId, new Set());
    }
    map.get(folderId)!.add(loc.deckId);
  }
  return map;
}

interface FolderState {
  folderTree: Folder[];
  flatFolders: Folder[];
  deckLocations: DeckLocation[];
  deckIdsByFolderId: Map<string | null, Set<string>>;
  expandedIds: Record<string, boolean>;
  isLoaded: boolean;

  refreshFolders: () => Promise<void>;
  refreshDeckLocations: () => Promise<void>;
  refreshAll: () => Promise<void>;
  toggleExpand: (id: string) => void;
  createFolder: (name: string, parentId?: string | null) => Promise<boolean>;
  renameFolder: (id: string, newName: string) => Promise<boolean>;
  moveFolder: (id: string, newParentId: string | null) => Promise<boolean>;
  deleteFolder: (id: string) => Promise<boolean>;
  moveDeckToFolder: (deckId: string, folderId: string | null) => Promise<boolean>;
  linkDeckToFolder: (deckId: string, folderId: string) => Promise<boolean>;
  getFolderById: (id: string | null) => Folder | undefined;
  getPrimaryFolderForDeck: (deckId?: string) => Folder | undefined;
}

export const useFolderStore = create<FolderState>((set, get) => ({
  folderTree: [],
  flatFolders: [],
  deckLocations: [],
  deckIdsByFolderId: new Map([[null, new Set()]]),
  expandedIds: {},
  isLoaded: false,

  refreshFolders: async () => {
    if (!isTauriRuntime()) {
      set({ isLoaded: true });
      return;
    }
    try {
      const tree = (await api.getFolderTree()) || [];
      const flat = flattenTree(tree);
      const deckIdsByFolderId = buildDeckIdsByFolder(flat, get().deckLocations);
      set({ folderTree: tree, flatFolders: flat, deckIdsByFolderId, isLoaded: true });
    } catch (err) {
      console.warn('[useFolderStore] refreshFolders failed:', err);
    }
  },

  refreshDeckLocations: async () => {
    if (!isTauriRuntime()) return;
    try {
      const locations = (await api.getDeckLocations()) || [];
      const deckIdsByFolderId = buildDeckIdsByFolder(get().flatFolders, locations);
      set({ deckLocations: locations, deckIdsByFolderId });
    } catch (err) {
      console.warn('[useFolderStore] refreshDeckLocations failed:', err);
    }
  },

  refreshAll: async () => {
    if (!isTauriRuntime()) {
      set({ isLoaded: true });
      return;
    }
    const [tree, locations] = await Promise.all([
      api.getFolderTree().catch(() => [] as Folder[]),
      api.getDeckLocations().catch(() => [] as DeckLocation[]),
    ]);
    const flat = flattenTree(tree || []);
    const deckIdsByFolderId = buildDeckIdsByFolder(flat, locations || []);
    set({
      folderTree: tree || [],
      flatFolders: flat,
      deckLocations: locations || [],
      deckIdsByFolderId,
      isLoaded: true,
    });
  },

  toggleExpand: (id) =>
    set((s) => ({
      expandedIds: { ...s.expandedIds, [id]: !s.expandedIds[id] },
    })),

  createFolder: async (name, parentId = null) => {
    const trimmed = name.trim();
    if (!trimmed) return false;
    const res = await api.createFolder(trimmed, parentId);
    if (res && res.ok === false) {
      toast.error(res.error || 'Không tạo được thư mục.');
      return false;
    }
    await get().refreshAll();
    if (parentId) {
      set((s) => ({ expandedIds: { ...s.expandedIds, [parentId]: true } }));
    }
    toast.success(`Đã tạo thư mục "${trimmed}"`);
    return true;
  },

  renameFolder: async (id, newName) => {
    const trimmed = newName.trim();
    if (!trimmed) return false;
    const res = await api.renameFolder(id, trimmed);
    if (res && res.ok === false) {
      toast.error(res.error || 'Không đổi tên được thư mục.');
      return false;
    }
    await get().refreshAll();
    toast.success(`Đã đổi tên thành "${trimmed}"`);
    return true;
  },

  moveFolder: async (id, newParentId) => {
    if (id === newParentId) return false;
    const res = await api.moveFolder(id, newParentId);
    if (res && res.ok === false) {
      toast.error(res.error || 'Không di chuyển được thư mục.');
      return false;
    }
    await get().refreshAll();
    if (newParentId) {
      set((s) => ({ expandedIds: { ...s.expandedIds, [newParentId]: true } }));
    }
    toast.success('Đã di chuyển thư mục');
    return true;
  },

  deleteFolder: async (id) => {
    const res = await api.deleteFolder(id);
    if (res && res.ok === false) {
      toast.error(res.error || 'Không xoá được thư mục.');
      return false;
    }
    await get().refreshAll();
    toast.success('Đã xoá thư mục');
    return true;
  },

  moveDeckToFolder: async (deckId, folderId) => {
    if (!deckId) return false;
    const res = await api.moveDeck(deckId, folderId);
    if (res && res.ok === false) {
      toast.error(res.error || 'Không thể di chuyển bộ thẻ.');
      return false;
    }
    await get().refreshAll();
    const targetName = folderId ? get().getFolderById(folderId)?.name || 'thư mục' : 'Thư mục gốc';
    toast.success(`Đã chuyển bộ thẻ vào "${targetName}"`);
    return true;
  },

  linkDeckToFolder: async (deckId, folderId) => {
    if (!deckId || !folderId) return false;
    const res = await api.linkDeck(deckId, folderId);
    if (res && res.ok === false) {
      toast.error(res.error || 'Không thể liên kết bộ thẻ.');
      return false;
    }
    await get().refreshAll();
    const targetName = get().getFolderById(folderId)?.name || 'thư mục';
    toast.success(`Đã liên kết bộ thẻ vào "${targetName}"`);
    return true;
  },

  getFolderById: (id) => {
    if (!id) return undefined;
    return get().flatFolders.find((f) => f.id === id);
  },

  getPrimaryFolderForDeck: (deckId) => {
    if (!deckId) return undefined;
    const loc = get().deckLocations.find((l) => l.deckId === deckId && !l.isLink);
    if (!loc?.folderId) return undefined;
    return get().flatFolders.find((f) => f.id === loc.folderId);
  },
}));

