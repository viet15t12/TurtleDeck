import tauriApi from '@platform/tauri-api.js';
import type {
  CatalogFetchAllResult,
  CatalogInstallResult,
  CatalogRepo,
  CatalogUpdateCheckResult,
  Deck,
  DeckLocation,
  Folder,
  Progress,
  Settings,
} from '@core/types';

export interface OpenDeckResult {
  ok: boolean;
  path?: string;
  deckKey?: string;
  deckText?: string;
  deck?: Deck;
  issues?: unknown[];
  error?: string;
  missing?: boolean;
  source?: string;
  assetCount?: number;
  group?: string;
  relPath?: string;
}

export interface TurtleDeckApi {
  platform: string;
  openDecks: (filePath?: string | string[]) => Promise<OpenDeckResult[]>;
  newDeck: () => Promise<OpenDeckResult | null>;
  duplicateDeck: (oldDeckKey: string) => Promise<OpenDeckResult>;
  importDeck: (kind?: string) => Promise<OpenDeckResult | null>;
  importSdeck: (targetFolderId?: string | null, filePaths?: string[]) => Promise<{ ok?: boolean; imported?: number; error?: string } | null>;
  saveDeck: (deckKey: string, deckText: string, opts?: Record<string, unknown>) => Promise<OpenDeckResult & { canceled?: boolean }>;
  closeDeck: (deckKey: string) => Promise<unknown>;
  deleteDeck: (opts: { path?: string; filePath?: string | null; deckKey?: string | null; deckId?: string; deleteFile?: boolean }) => Promise<{ ok?: boolean; error?: string }>;
  showInFolder: (filePath: string) => Promise<{ ok?: boolean; error?: string } | null>;
  exportCopy: (filePath: string) => Promise<{ ok?: boolean; canceled?: boolean; path?: string; error?: string } | null>;
  addImages: (deckKey: string) => Promise<{ ok?: boolean; added?: string[]; error?: string } | null>;
  addImageBytes: (deckKey: string, name: string, bytes: Uint8Array) => Promise<{ ok?: boolean; path?: string; error?: string } | null>;
  listAssets: (deckKey: string) => Promise<string[]>;
  removeAsset: (deckKey: string, assetPath: string) => Promise<{ ok?: boolean; error?: string } | null>;
  loadProgress: () => Promise<Progress | null>;
  saveProgress: (data: Progress) => Promise<{ ok?: boolean; error?: string }>;
  exportProgress: () => Promise<{ ok?: boolean; canceled?: boolean; path?: string; error?: string } | null>;
  listBackups: () => Promise<Array<{ name: string; size?: number; mtime?: number }>>;
  createBackup: () => Promise<{ ok?: boolean; name?: string; error?: string } | null>;
  restoreBackup: (name: string) => Promise<{ ok?: boolean; error?: string } | null>;
  openBackupsFolder: () => Promise<{ ok?: boolean; error?: string } | null>;
  loadSettings: () => Promise<Partial<Settings> | null>;
  saveSettings: (data: Partial<Settings>) => Promise<{ ok?: boolean; error?: string; settings?: Settings }>;
  getLibraryDir: () => Promise<string | null>;
  pickLibraryDir: () => Promise<string | null>;
  setLibraryDir: (dir: string) => Promise<{ ok?: boolean; error?: string }>;
  scanLibrary: () => Promise<OpenDeckResult[] | { files?: OpenDeckResult[] }>;
  createFolder: (name: string, parentId?: string | null) => Promise<{ ok?: boolean; folder?: Folder; code?: string; error?: string }>;
  renameFolder: (id: string, newName: string) => Promise<{ ok?: boolean; code?: string; error?: string }>;
  moveFolder: (id: string, newParentId?: string | null) => Promise<{ ok?: boolean; code?: string; error?: string }>;
  deleteFolder: (id: string) => Promise<{ ok?: boolean; code?: string; error?: string }>;
  reorderFolders: (parentId: string | null, orderedIds: string[]) => Promise<{ ok?: boolean; error?: string }>;
  getFolderTree: () => Promise<Folder[]>;
  moveDeck: (deckId: string, newFolderId?: string | null) => Promise<{ ok?: boolean; code?: string; error?: string }>;
  linkDeck: (deckId: string, targetFolderId?: string | null) => Promise<{ ok?: boolean; code?: string; error?: string }>;
  unlinkDeck: (locationId: string, deleteFile?: boolean) => Promise<{ ok?: boolean; code?: string; error?: string }>;
  getDeckLocations: (deckId?: string) => Promise<DeckLocation[]>;
  catalogListRepos: () => Promise<CatalogRepo[]>;
  catalogAddRepo: (url: string, name?: string) => Promise<{ ok?: boolean; repo?: CatalogRepo; deckCount?: number; error?: string }>;
  catalogRemoveRepo: (repoId: string) => Promise<{ ok?: boolean; error?: string }>;
  catalogToggleRepo: (repoId: string, enabled: boolean) => Promise<{ ok?: boolean; error?: string }>;
  catalogFetchAll: (forceRefresh?: boolean) => Promise<CatalogFetchAllResult>;
  catalogCheckUpdates: () => Promise<CatalogUpdateCheckResult>;
  catalogInstallDeck: (repoId: string, deckId: string, forceOverwrite?: boolean) => Promise<CatalogInstallResult>;
  onDeckChanged: (cb: (payload: { deckKey?: string; path?: string }) => void) => () => void;
  onFolderChanged: (cb: (payload: unknown) => void) => () => void;
  onDeckMoved: (cb: (payload: unknown) => void) => () => void;
  onDeckLinked: (cb: (payload: unknown) => void) => () => void;
  onDeckUnlinked: (cb: (payload: unknown) => void) => () => void;
  onWatchError: (cb: (payload: { path?: string; error?: string }) => void) => () => void;
  onFileAdded: (cb: (payload: { path?: string; group?: string }) => void) => () => void;
  onFileRemoved: (cb: (payload: { path?: string; deckId?: string }) => void) => () => void;
  onOpenExternal: (cb: (payload: { path?: string }) => void) => () => void;
  notifyReady: () => void;
}

export const api = tauriApi as unknown as TurtleDeckApi;

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  );
}

