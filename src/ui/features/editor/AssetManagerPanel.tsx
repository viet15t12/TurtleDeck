import { useMemo, useState } from 'react';
import { Copy, Image as ImageIcon, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { unusedAssets } from '@core/deckmodel';
import { assetUrl } from '@core/richtext.js';
import { useEditorStore } from '@/stores/useEditorStore';
import { confirmAction } from '@/stores/useConfirmStore';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function AssetManagerPanel({
  onInsertAtCursor,
}: {
  onInsertAtCursor?: (snippet: string) => void;
}) {
  const deck = useEditorStore((s) => s.deck);
  const deckKey = useEditorStore((s) => s.deckKey);
  const assets = useEditorStore((s) => s.assets);
  const addImagesFromDialog = useEditorStore((s) => s.addImagesFromDialog);
  const addImageFromBytes = useEditorStore((s) => s.addImageFromBytes);
  const removeAssetByPath = useEditorStore((s) => s.removeAssetByPath);

  const [dragOver, setDragOver] = useState(false);

  const unusedSet = useMemo(() => {
    if (!deck) return new Set<string>();
    const list = unusedAssets(deck as never, assets) as string[];
    return new Set(list || []);
  }, [deck, assets]);

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files).filter((f) =>
      /\.(png|jpe?g|gif|webp|svg)$/i.test(f.name)
    );
    for (const file of files) {
      const buf = await file.arrayBuffer();
      await addImageFromBytes(file.name, new Uint8Array(buf));
    }
  };

  const copyPath = async (p: string) => {
    try {
      await navigator.clipboard.writeText(p);
      toast.success(`Đã sao chép "${p}"`);
    } catch {
      toast.error('Không sao chép được');
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => void handleDrop(e)}
      className={cn(
        'flex h-full flex-col bg-[var(--bg-sidebar)] transition-colors',
        dragOver && 'ring-1 ring-inset ring-[var(--accent)] bg-[var(--accent-soft)]/30'
      )}
    >
      <div className="flex h-[38px] items-center justify-between border-b border-[var(--border-subtle)] px-3">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)]">
          <ImageIcon className="h-[14px] w-[14px] text-[var(--text-tertiary)]" strokeWidth={1.6} />
          <span>Hình ảnh ({assets.length})</span>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void addImagesFromDialog()}>
          <Plus className="h-3.5 w-3.5" />
          Thêm
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {assets.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-[8px] border border-dashed border-[var(--border-strong)] p-6 text-center text-[12px] text-[var(--text-tertiary)]">
            <Upload className="h-5 w-5" strokeWidth={1.5} />
            <span>Kéo thả ảnh PNG/JPG/WebP/SVG vào đây hoặc bấm "Thêm"</span>
          </div>
        ) : (
          assets.map((assetPath) => {
            const src = assetUrl(assetPath, deckKey);
            const isUnused = unusedSet.has(assetPath);

            return (
              <div
                key={assetPath}
                className="group rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 space-y-2"
              >
                <div className="flex items-center gap-2.5">
                  {src ? (
                    <img
                      src={src}
                      alt={assetPath}
                      className="h-10 w-10 shrink-0 rounded-[4px] border border-[var(--border-subtle)] object-cover bg-[var(--bg-canvas)]"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] bg-[var(--bg-canvas)] text-[var(--text-tertiary)]">
                      <ImageIcon className="h-4 w-4" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-[11.5px] text-[var(--text-primary)]">
                      {assetPath}
                    </div>
                    {isUnused && (
                      <span className="inline-block mt-0.5 rounded-[4px] bg-[var(--warning)]/15 px-1.5 py-0.5 text-[10px] text-[var(--warning)]">
                        Chưa dùng
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {onInsertAtCursor && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1 text-[11.5px]"
                      onClick={() => onInsertAtCursor(`![mô tả](${assetPath})`)}
                    >
                      Chèn Markdown
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void copyPath(assetPath)}
                    title="Sao chép đường dẫn"
                  >
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Xoá ảnh?',
                        description: `Xoá ảnh "${assetPath}" khỏi gói thẻ?`,
                        confirmLabel: 'Xoá ảnh',
                        destructive: true,
                      });
                      if (ok) {
                        void removeAssetByPath(assetPath);
                      }
                    }}
                    title="Xoá ảnh"
                    className="hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

