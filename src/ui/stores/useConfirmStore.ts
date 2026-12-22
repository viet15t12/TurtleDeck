import { create } from 'zustand';

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export interface PendingConfirm extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

interface ConfirmState {
  pending: PendingConfirm | null;
  ask: (options: ConfirmOptions) => Promise<boolean>;
  respond: (confirmed: boolean) => void;
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  pending: null,

  ask: (options) => {
    const prev = get().pending;
    if (prev) {
      prev.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      set({
        pending: {
          ...options,
          resolve,
        },
      });
    });
  },

  respond: (confirmed) => {
    const cur = get().pending;
    if (!cur) return;
    set({ pending: null });
    cur.resolve(confirmed);
  },
}));

/**
 * Mở hộp thoại xác nhận dùng chung và trả về `true` chỉ khi người dùng bấm xác nhận.
 * Bấm Huỷ, Esc hoặc click ra ngoài đều trả về `false`.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return useConfirmStore.getState().ask(options);
}
