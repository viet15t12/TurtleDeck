import { useMemo } from 'react';
import { makeRich } from '@core/richtext.js';
import { cn } from '@/lib/utils';

interface RichTextProps {
  text?: string | null;
  deckKey?: string | null;
  inline?: boolean;
  className?: string;
}

export function RichText({ text, deckKey, inline = false, className }: RichTextProps) {
  const html = useMemo(() => {
    if (!text) return '';
    const rich = (makeRich as unknown as (key: string) => { html: (s: string) => string; inline: (s: string) => string })(
      deckKey || ''
    );
    return inline ? rich.inline(text) : rich.html(text);
  }, [text, deckKey, inline]);

  if (!text) return null;

  if (inline) {
    return (
      <span
        className={cn('rich-text select-text', className)}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <div
      className={cn('rich-text select-text', className)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
