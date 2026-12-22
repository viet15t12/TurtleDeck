import { create } from 'zustand';
import { toast } from 'sonner';
import type { Deck, DeckItem, Entry } from '@core/types';
import {
  addItem,
  changeType,
  duplicateItem,
  moveItem,
  newItem,
  newItemLike,
  removeItems,
  updateItem,
} from '@core/deckmodel';
import { validateDeckJson } from '../../views/editor/jsonvalidate.js';
import { api, isTauriRuntime } from '@/lib/api';
import { fileName } from '@/lib/path';
import { useLibraryStore } from '@/stores/useLibraryStore';

export type EditorMode = 'visual' | 'json';

const MAX_HISTORY = 60;

interface EditorState {
  uid: number | null;
  deckKey: string;
  path: string | null;
  deck: Deck | null;
  jsonText: string;
  savedJsonText: string;
  mode: EditorMode;
  selectedItemId: string | null;
  dirty: boolean;
  saving: boolean;
  past: Deck[];
  future: Deck[];
  assets: string[];

  openEditor: (entry: Entry) => void;
  setTitle: (title: string) => void;
  selectItem: (id: string | null) => void;
  applyDeckMutation: (fn: (deck: Deck) => Deck, nextSelectedId?: string | null) => void;
  addNewItem: (type?: string) => void;
  duplicateSelectedItem: (id?: string) => void;
  deleteItemById: (id: string) => void;
  moveItemByDelta: (id: string, delta: -1 | 1) => void;
  updateItemFields: (id: string, patch: Record<string, unknown>) => void;
  changeItemTypeById: (id: string, nextType: string) => void;
  undo: () => void;
  redo: () => void;
  setJsonText: (text: string) => void;
  switchMode: (nextMode: EditorMode) => { ok: boolean; error?: string };
  revertJsonToValidDeck: () => void;
  save: (saveAs?: boolean) => Promise<boolean>;
  refreshAssets: () => Promise<void>;
  addImagesFromDialog: () => Promise<string[]>;
  addImageFromBytes: (name: string, bytes: Uint8Array) => Promise<string | null>;
  removeAssetByPath: (assetPath: string) => Promise<void>;
}

export const useEditorStore = create<EditorState>((set, get) => ({
  uid: null,
  deckKey: '',
  path: null,
  deck: null,
  jsonText: '',
  savedJsonText: '',
  mode: 'visual',
  selectedItemId: null,
  dirty: false,
  saving: false,
  past: [],
  future: [],
  assets: [],

  openEditor: (entry) => {
    const clonedDeck: Deck | null = entry.deck
      ? JSON.parse(JSON.stringify(entry.deck))
      : null;
    const text =
      entry.deckText || (clonedDeck ? JSON.stringify(clonedDeck, null, 2) : '');
    const firstId = clonedDeck?.items?.[0]?.id ?? null;

    set({
      uid: entry.uid,
      deckKey: entry.deckKey || '',
      path: entry.path ?? null,
      deck: clonedDeck,
      jsonText: text,
      savedJsonText: text,
      mode: 'visual',
      selectedItemId: firstId,
      dirty: false,
      saving: false,
      past: [],
      future: [],
      assets: [],
    });

    void get().refreshAssets();
  },

  setTitle: (title) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    get().applyDeckMutation((d) => ({
      ...d,
      meta: { ...d.meta, title: trimmed },
    }));
  },

  selectItem: (id) => set({ selectedItemId: id }),

  applyDeckMutation: (fn, nextSelectedId) => {
    const cur = get().deck;
    if (!cur) return;
    const next = fn(cur);
    const past = [...get().past.slice(-(MAX_HISTORY - 1)), cur];
    set({
      deck: next,
      jsonText: JSON.stringify(next, null, 2),
      dirty: true,
      past,
      future: [],
      ...(nextSelectedId !== undefined ? { selectedItemId: nextSelectedId } : {}),
    });
  },

  addNewItem: (type) => {
    const cur = get().deck;
    if (!cur) return;
    const item: DeckItem = type
      ? (newItem(type as never, cur as never) as DeckItem)
      : (newItemLike(cur as never) as DeckItem);
    get().applyDeckMutation((d) => addItem(d as never, item as never) as Deck, item.id);
  },

  duplicateSelectedItem: (id) => {
    const cur = get().deck;
    const targetId = id ?? get().selectedItemId;
    if (!cur || !targetId) return;
    const res = duplicateItem(cur as never, targetId) as { deck: Deck; item?: DeckItem } | Deck;
    const nextDeck = 'deck' in res ? res.deck : res;
    const newId = 'item' in res && res.item?.id ? res.item.id : targetId;
    get().applyDeckMutation(() => nextDeck, newId);
  },

  deleteItemById: (id) => {
    const cur = get().deck;
    if (!cur) return;
    const idx = cur.items.findIndex((it) => it.id === id);
    const nextDeck = removeItems(cur as never, [id]) as Deck;
    const fallback =
      nextDeck.items[Math.min(idx, nextDeck.items.length - 1)]?.id ?? null;
    get().applyDeckMutation(() => nextDeck, fallback);
  },

  moveItemByDelta: (id, delta) => {
    const cur = get().deck;
    if (!cur) return;
    const idx = cur.items.findIndex((it) => it.id === id);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= cur.items.length) return;
    get().applyDeckMutation((d) => moveItem(d as never, idx, targetIdx) as Deck);
  },

  updateItemFields: (id, patch) => {
    get().applyDeckMutation((d) => updateItem(d as never, id, patch as never) as Deck);
  },

  changeItemTypeById: (id, nextType) => {
    get().applyDeckMutation((d) => ({
      ...d,
      items: d.items.map((it) =>
        it.id === id ? (changeType(it as never, nextType as never) as DeckItem) : it
      ),
    }));
  },

  undo: () => {
    const { past, deck, future } = get();
    if (past.length === 0 || !deck) return;
    const prev = past[past.length - 1];
    set({
      deck: prev,
      jsonText: JSON.stringify(prev, null, 2),
      past: past.slice(0, -1),
      future: [deck, ...future.slice(0, MAX_HISTORY - 1)],
      dirty: true,
    });
  },

  redo: () => {
    const { future, deck, past } = get();
    if (future.length === 0 || !deck) return;
    const next = future[0];
    set({
      deck: next,
      jsonText: JSON.stringify(next, null, 2),
      past: [...past.slice(-(MAX_HISTORY - 1)), deck],
      future: future.slice(1),
      dirty: true,
    });
  },

  setJsonText: (text) =>
    set((s) => ({
      jsonText: text,
      dirty: text !== s.savedJsonText,
    })),

  switchMode: (nextMode) => {
    const { mode, deck, jsonText, assets } = get();
    if (mode === nextMode) return { ok: true };

    if (nextMode === 'json') {
      const formatted = deck ? JSON.stringify(deck, null, 2) : jsonText;
      set({ mode: 'json', jsonText: formatted });
      return { ok: true };
    }

    // json -> visual: validate before switching
    const check = validateDeckJson(jsonText, assets) as unknown as {
      ok: boolean;
      canSwitchToVisual: boolean;
      switchBlockReason?: string | null;
      deck?: Deck | null;
      syntaxError?: { message: string; line: number } | null;
    };

    if (!check.canSwitchToVisual || !check.deck) {
      const errMsg =
        check.syntaxError?.message ||
        check.switchBlockReason ||
        'JSON không hợp lệ, chưa thể chuyển sang chế độ Thủ công.';
      return { ok: false, error: errMsg };
    }

    const nextDeck = check.deck;
    const curSelected = get().selectedItemId;
    const stillExists = nextDeck.items.some((it) => it.id === curSelected);
    set({
      mode: 'visual',
      deck: nextDeck,
      selectedItemId: stillExists ? curSelected : (nextDeck.items[0]?.id ?? null),
    });
    return { ok: true };
  },

  revertJsonToValidDeck: () => {
    const deck = get().deck;
    if (!deck) return;
    set({
      jsonText: JSON.stringify(deck, null, 2),
      mode: 'visual',
    });
    toast.info('Đã khôi phục JSON về bản hợp lệ gần nhất.');
  },

  save: async (saveAs = false) => {
    const { uid, deckKey, mode, deck, jsonText, assets, saving } = get();
    if (saving) return false;

    let textToSave = jsonText;
    let parsedDeck = deck;

    if (mode === 'json') {
      const check = validateDeckJson(jsonText, assets) as unknown as {
        canSwitchToVisual: boolean;
        deck?: Deck | null;
        syntaxError?: { message: string; line: number } | null;
      };
      if (!check.canSwitchToVisual || !check.deck) {
        toast.error(
          `Không thể lưu vì JSON có lỗi cú pháp: ${check.syntaxError?.message || 'Lỗi cấu trúc'}`
        );
        return false;
      }
      parsedDeck = check.deck;
      textToSave = jsonText;
    } else if (deck) {
      textToSave = JSON.stringify(deck, null, 2);
    }

    if (!isTauriRuntime()) {
      set({ dirty: false, deck: parsedDeck, jsonText: textToSave, savedJsonText: textToSave });
      toast.success('Đã lưu (chế độ xem trước trình duyệt)');
      return true;
    }

    if (!deckKey) {
      toast.error('Thiếu deckKey để lưu bộ thẻ.');
      return false;
    }

    set({ saving: true });
    try {
      const res = await api.saveDeck(deckKey, textToSave, { saveAs });
      if (res?.canceled) {
        return false;
      }
      if (!res?.ok) {
        toast.error(`Không lưu được: ${res?.error || 'Lỗi không rõ'}`);
        return false;
      }

      set({
        dirty: false,
        path: res.path ?? get().path,
        deck: parsedDeck,
        jsonText: textToSave,
        savedJsonText: textToSave,
      });

      // Sync back to useLibraryStore
      if (uid !== null) {
        useLibraryStore.setState((s) => ({
          entries: s.entries.map((e) =>
            e.uid === uid
              ? {
                  ...e,
                  path: res.path ?? e.path,
                  deck: parsedDeck ?? e.deck,
                  deckText: textToSave,
                  status: 'ok',
                }
              : e
          ),
        }));
        await useLibraryStore.getState().persistDeckPaths();
      }

      toast.success(`Đã lưu "${fileName(res.path || get().path)}"`);
      return true;
    } finally {
      set({ saving: false });
    }
  },

  refreshAssets: async () => {
    const { deckKey } = get();
    if (!deckKey || !isTauriRuntime()) return;
    try {
      const list = await api.listAssets(deckKey);
      set({ assets: Array.isArray(list) ? list : [] });
    } catch {
      // ignore
    }
  },

  addImagesFromDialog: async () => {
    const { deckKey } = get();
    if (!deckKey || !isTauriRuntime()) {
      toast.info('Thêm ảnh cần chạy trong cửa sổ Tauri.');
      return [];
    }
    const res = await api.addImages(deckKey);
    if (res && res.ok === false) {
      toast.error(res.error || 'Không thêm được ảnh.');
      return [];
    }
    await get().refreshAssets();
    const added = Array.isArray(res?.added) ? res.added : [];
    if (added.length > 0) {
      toast.success(`Đã thêm ${added.length} ảnh vào gói thẻ`);
    }
    return added;
  },

  addImageFromBytes: async (name, bytes) => {
    const { deckKey } = get();
    if (!deckKey || !isTauriRuntime()) return null;
    const res = await api.addImageBytes(deckKey, name, bytes);
    if (!res?.ok || !res.path) {
      toast.error(res?.error || 'Không lưu được ảnh.');
      return null;
    }
    await get().refreshAssets();
    toast.success(`Đã thêm ảnh "${res.path}"`);
    return res.path;
  },

  removeAssetByPath: async (assetPath) => {
    const { deckKey } = get();
    if (!deckKey || !isTauriRuntime()) return;
    const res = await api.removeAsset(deckKey, assetPath);
    if (res && res.ok === false) {
      toast.error(res.error || 'Không xoá được ảnh.');
      return;
    }
    await get().refreshAssets();
    toast.success(`Đã xoá ảnh "${assetPath}"`);
  },
}));
