export type HighlightColor = 'green' | 'yellow' | 'red';
export interface HighlightMatch {
  raw: string;
  color: HighlightColor;
  content: string;
}

export function matchHighlight(src: string, prevChar?: string): HighlightMatch | null;
export function toPlain(md: unknown, formula?: string): string;
export function makeRich(deckKey: string): { html: (md: unknown) => string; inline: (md: unknown) => string };
export function renderMarkdown(text: string, deckKey?: string): string;
export function renderInlineMarkdown(text: string, deckKey?: string): string;
export function assetUrl(href: string, deckKey: string): string | null;
