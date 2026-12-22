# Question Keyword Highlight (3 Colors) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Support 3-color keyword highlighting (`==...==` green default, `==y:...==` yellow, `==r:...==` red) in deck questions across Markdown rendering, plain-text extraction, light/dark themes with verified WCAG contrast, and Visual Editor quick-highlight controls.

**Architecture:** A single pure scanner `matchHighlight(src, prevChar)` in `src/core/richtext.js` drives both a `marked` inline extension (with `start()` + `tokenizer()` + `renderer()`) and `toPlain()` stripping outside code/math spans. Theme contrast is handled via opaque `color-mix(in srgb, ...)` CSS tokens in `src/styles/themes/tokens.css` verified mathematically by `scripts/check-contrast.ts`. Visual Editor uses a pure `applyHighlightTransform()` helper wrapped in a small `HighlightTextarea` component that preserves native `Ctrl+Z` undo.

**Tech Stack:** TypeScript, React 19, Marked 18, KaTeX, DOMPurify, Tailwind CSS v4, Node test runner (`node --test`).

**Spec:** [2026-12-22-question-highlight-design.md](file:///home/viet15t12/work/01_project/TurtleDeck/docs/superpowers/specs/2026-12-22-question-highlight-design.md)

## Global Constraints

- Fixed 3 colors only: `green` (default for `==...==`, aliases `g:`, `green:`), `yellow` (`y:`, `yellow:`), `red` (`r:`, `red:`), case-insensitive prefixes.
- Zero hardcoded hex/rgb/hsl colors in `src/ui/` (`npm run check:hex` must pass).
- Contrast verified across all 16 themes via `npm run check:contrast` (Soft themes ≥ 4.5:1, Focus themes ≥ 7:1) using sRGB `color-mix` matching CSS.
- Opaque highlight background mixed with `var(--surface)` (no `transparent`) so contrast holds even when `RichText` is rendered on tinted/selected surfaces.
- Known boundary limitation documented: bare operators in punctuation like `(==) và (==)` or `"==" và "=="` must be wrapped in backticks `` `==` ``.

## Review Focus

- Shell variables containing `$` inside or after a highlight (`==$HOME== khác gì $PATH`, `==$HOME== và ==$PATH==`) must not be swallowed as LaTeX math spans.
- Highlight in the middle of a sentence (`Chọn đáp án ==r:sai== nhất`) must be found via `start()` and not swallowed by `marked`'s default text token.
- Highlight toggling in Visual Editor when the user clicks a color button with cursor/selection inside an existing `==...==` span must toggle off (same color) or swap prefix (different color) instead of producing nested `====`.
- Multiple consecutive highlights on the same line (`==một== và ==y:hai== và ==r:ba==`) must each render independently without greedily spanning across each other.
- `toPlain()` must preserve `==` inside fenced code blocks (```` ``` ````) and inline code spans (`` `if (a==b || c==d)` ``) while stripping valid highlights outside them.

---

### Task 1: Highlight Scanner, `marked` Extension, and `toPlain()` in `richtext.js`

**Files:**
- Modify: `src/core/richtext.js:1-93`
- Modify: `src/core/richtext.d.ts`
- Test: `test/richtext.test.mjs`

**Interfaces:**
- Consumes: `Marked`, `markedKatex`, `DOMPurify` already imported in `src/core/richtext.js`.
- Produces:
  - `matchHighlight(src: string, prevChar?: string): { raw: string; color: 'green' | 'yellow' | 'red'; content: string } | null`
  - `makeRich(deckKey: string)` rendering `<mark class="hl hl-green|hl-yellow|hl-red">...</mark>` for valid highlights (both `.html()` and `.inline()`)
  - `toPlain(md: string, formula?: string): string` stripping valid highlights outside code/math spans while preserving `==` in code and plain comparisons

- [ ] **Step 1: Write failing tests in `test/richtext.test.mjs`**

Add tests covering:
1. All 3 colors & aliases (`==xanh==`, `==g:xanh==`, `==green:xanh==`, `==y:vàng==`, `==yellow:vàng==`, `==r:đỏ==`, `==red:đỏ==`, case-insensitive `==R:ĐỎ==`) and mid-sentence + multiple highlights on one line (`Chọn ==một== và ==y:hai== và ==r:ba==`).
2. Inline markdown inside highlight (`==**đậm**==` → `<mark class="hl hl-green"><strong>đậm</strong></mark>`) and `==a == b==` → `<mark class="hl hl-green">a == b</mark>`.
3. Shell variables with `$`:
   - `==$HOME== khác gì $PATH` → `<mark class="hl hl-green">$HOME</mark> khác gì $PATH`
   - `==$HOME== và ==$PATH==` → two green `<mark>` tags
   - `==$a == b$==` → `<mark class="hl hl-green">` containing KaTeX `<span class="katex">`
4. Non-highlights (must NOT produce `<mark>`):
   - `Khi a == b và c == d thì sao?`
   - `a==b && c==d`
   - ``==x `==``
   - ``==x `==` ``
   - `==x $a==b$`
   - `Chuỗi base64 YWJj==`
   - `` `==not highlighted==` ``
5. `toPlain()`:
   - `toPlain('Chọn ==r:không== đúng và ==xanh==') === 'Chọn không đúng và xanh'`
   - `toPlain('Khi a == b và c == d') === 'Khi a == b và c == d'`
   - ``toPlain('Chạy `if (a==b || c==d)` nhé') === 'Chạy if (a==b || c==d) nhé'``
   - Fenced code block with `==` preserved.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import ./tools/register-test-hooks.mjs --test test/richtext.test.mjs`
Expected: FAIL because highlight extension and `toPlain` stripping are not implemented yet.

- [ ] **Step 3: Implement `matchHighlight`, `highlightExtension`, and `toPlain` update in `src/core/richtext.js`**

Algorithm details:
- Define `BOUNDARY_CHAR = /[\p{L}\p{N}=]/u` and `MATH_RULE = /^(\${1,2})(?!\$)((?:\\.|[^\\\n])*?(?:\\.|[^\\\n\$]))\1/` (matching `marked-katex.js` `inlineRuleNonStandard`).
- `matchHighlight(src, prevChar = '')`:
  1. Must start with `==` and `prevChar` must not match `BOUNDARY_CHAR`.
  2. Check optional prefix `/^(green|yellow|red|g|y|r):/i` after `==`; map `g|green -> 'green'`, `y|yellow -> 'yellow'`, `r|red -> 'red'`, default `'green'`.
  3. First char of content (at `contentStart`) must exist and not be `\s`, `\n`, or `=`.
  4. Scan `i` from `contentStart` to `src.length` (stopping at `\n`):
     - If `src[i] === '`'` (backtick run of length `ticks`): find matching closing run of exact length `ticks` on the same line. If found, jump past it; if NOT found, return `null` (prevents closing past an unclosed backtick like ``==x `==``).
     - If `src[i] === '$'`: test `MATH_RULE` at `src.slice(i)`. Only skip it as a math span if the matched inner content does not end with `\s` AND the char immediately after the closing `$` is not `[\p{L}\p{N}]` (so `==$HOME== khác gì $PATH` and `==$HOME== và ==$PATH==` are NOT treated as math, while `==x $a==b$` and `==$a == b$==` ARE skipped as math).
     - If `src.startsWith('==', i)` and `i > contentStart`: check char before `i` is not `\s` or `=` AND char after `i + 2` is not `BOUNDARY_CHAR`. If valid, return `{ raw: src.slice(0, i + 2), color, content: src.slice(contentStart, i) }`.
  5. Return `null` if no closing `==` found.
- Register `highlight` inline extension in `makeRich()` with:
  - `start(src)`: loop `indexOf('==', pos)` skipping runs where `src[idx - 1]` is `BOUNDARY_CHAR`, returning the first index where `matchHighlight(src.slice(idx), idx > 0 ? src[idx - 1] : '')` is non-null.
  - `tokenizer(src, tokens)`: extract `prevChar` from the last token's `raw` (if any), call `matchHighlight(src, prevChar)`, and return `{ type: 'highlight', raw, color, tokens: this.lexer.inlineTokens(content) }`.
  - `renderer(token)`: return `<mark class="hl hl-${token.color}">${this.parser.parseInline(token.tokens)}</mark>`.
- Ensure DOMPurify `CFG` allows `<mark>` and `class` (DOMPurify allows both by default; verify in tests).
- In `toPlain(md, formula)`: before stripping markdown punctuation, run a single-pass scanner `stripHighlights(str)` that copies fenced code blocks (`` ``` ``), inline backtick spans, and math spans verbatim, and outside them calls `matchHighlight` to replace `==[prefix:]content==` with `stripHighlights(content)`.
- Update `src/core/richtext.d.ts` to declare `matchHighlight`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --import ./tools/register-test-hooks.mjs --test test/richtext.test.mjs`
Expected: PASS (all existing + new tests green).

- [ ] **Step 5: Commit**

```bash
git add src/core/richtext.js src/core/richtext.d.ts test/richtext.test.mjs
git commit -m "feat(richtext): add 3-color ==highlight== markdown syntax and safe toPlain stripping"
```

---

### Task 2: Highlight Theme Tokens, CSS Styles, and Contrast Verification

**Files:**
- Modify: `src/styles/themes/tokens.css`
- Modify: `src/ui/styles/globals.css:142-193`
- Modify: `src/styles/base.css:420-440`
- Modify: `scripts/check-contrast.ts`

**Interfaces:**
- Consumes: Base theme tokens `--surface`, `--text`, `--success`, `--warning`, `--danger` from `src/styles/themes/*.css`.
- Produces:
  - CSS custom properties `--hl-{green,yellow,red}-{bg,fg,border}` on `:root, [data-theme]` (dark default) and light theme `[data-theme="..."]` selectors.
  - `.rich-text mark.hl`, `.hl-green`, `.hl-yellow`, `.hl-red` styles.
  - `scripts/check-contrast.ts` verifying sRGB `color-mix` contrast for all 3 `--hl-*-fg / --hl-*-bg` pairs across all 16 themes.

- [ ] **Step 1: Add sRGB `color-mix` contrast check to `scripts/check-contrast.ts`**

Add `mixSrgb(hexA: string, pctA: number, hexB: string): string` (matching CSS `color-mix(in srgb, A pctA%, B)`) and parse `--hl-{green,yellow,red}-{bg,fg}` ratios from `src/styles/themes/tokens.css` (or define the exact light/dark mix percentages shared with `tokens.css`), checking:
- `--hl-green-fg / --hl-green-bg`
- `--hl-yellow-fg / --hl-yellow-bg`
- `--hl-red-fg / --hl-red-bg`
against `min = info.group === 'focus' ? 7 : 4.5` on every theme in `THEMES`.

- [ ] **Step 2: Run `npm run check:contrast` to verify it fails before tokens are added (or verifies missing tokens)**

Run: `npm run check:contrast`
Expected: FAIL because `--hl-*` tokens are not yet defined in `tokens.css`.

- [ ] **Step 3: Add `--hl-*` tokens in `src/styles/themes/tokens.css` and `.rich-text mark.hl` styles in `globals.css` and `base.css`**

- In `src/styles/themes/tokens.css`:
  - Dark default on `:root, [data-theme]` using opaque `color-mix(in srgb, var(--success|warning|danger) X%, var(--surface))` for `-bg`, `color-mix(in srgb, var(--success|warning|danger) Y%, var(--text))` for `-fg`, and `color-mix(in srgb, var(--success|warning|danger) Z%, var(--surface))` for `-border`.
  - Light theme override on `[data-theme="light"], [data-theme="paper-hc"], [data-theme="sepia-paper"], [data-theme="sakura-dawn"], [data-theme="lavender-haze"], [data-theme="mint-paper"], [data-theme="eink-gray"]` with tuned pastel background + high-contrast dark tinted foreground.
- In `src/ui/styles/globals.css` (and `src/styles/base.css`):
  - Style `.rich-text mark.hl` with `padding: 0.05em 0.32em`, `border-radius: 4px`, `font-weight: 500`, `border: 1px solid transparent`, `box-decoration-break: clone`, and `.hl-green` / `.hl-yellow` / `.hl-red` referencing only `var(--hl-*-bg)`, `var(--hl-*-fg)`, `var(--hl-*-border)`.

- [ ] **Step 4: Run `npm run check:contrast` and `npm run check:hex`**

Run: `npm run check:contrast && npm run check:hex`
Expected: Both PASS across all 16 themes with 0 hardcoded hex colors in `src/ui/`. (Tune `color-mix` percentages in `tokens.css` if any Focus or Soft theme is under threshold.)

- [ ] **Step 5: Commit**

```bash
git add src/styles/themes/tokens.css src/ui/styles/globals.css src/styles/base.css scripts/check-contrast.ts
git commit -m "feat(themes): add light/dark contrast-verified highlight tokens and mark styles"
```

---

### Task 3: Visual Editor Highlight Toolbar & Toggle Helper

**Files:**
- Create: `src/ui/features/editor/highlightHelper.ts`
- Create: `src/ui/features/editor/HighlightTextarea.tsx`
- Modify: `src/ui/features/editor/VisualEditor.tsx`
- Create: `test/highlight-helper.test.mjs`

**Interfaces:**
- Consumes: CSS tokens `--hl-{green,yellow,red}-{bg,fg,border}` from Task 2; `updateItemFields` in `VisualEditor.tsx`.
- Produces:
  - `applyHighlightTransform(text: string, selStart: number, selEnd: number, color: 'green' | 'yellow' | 'red'): { replaceStart: number; replaceEnd: number; replacement: string; nextSelStart: number; nextSelEnd: number }`
  - `HighlightTextarea` React component (`label`, `value`, `onChange`, `rows?`, `placeholder?`, `hint?`)

- [ ] **Step 1: Write failing unit tests in `test/highlight-helper.test.mjs`**

Test `applyHighlightTransform`:
1. Wrap selected plain text:
   - green: `('Chọn lệnh không xóa', 10, 15, 'green')` → replaces `10..15` with `'==không=='`, selects inner text `'không'`.
   - yellow: wraps with `'==y:không=='`.
   - red: wraps with `'==r:không=='`.
2. Empty selection inserts placeholder `'==từ khóa=='` / `'==y:từ khóa=='` / `'==r:từ khóa=='` and selects `'từ khóa'`.
3. Toggle off when selection is inside or covers an existing highlight of the **same** color:
   - `('Chọn ==không== xóa', 7, 12, 'green')` → replaces `5..14` with `'không'` (no `==`).
   - `('Chọn ==r:không== xóa', 5, 16, 'red')` → replaces `5..16` with `'không'`.
4. Swap color when selection is inside or covers an existing highlight of a **different** color (never produces `====`):
   - `('Chọn ==không== xóa', 7, 12, 'red')` → replaces `5..14` with `'==r:không=='`.
   - `('Chọn ==r:không== xóa', 9, 14, 'yellow')` → replaces `5..16` with `'==y:không=='`.
   - `('Chọn ==y:không== xóa', 9, 14, 'green')` → replaces `5..16` with `'==không=='`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import ./tools/register-test-hooks.mjs --test test/highlight-helper.test.mjs`
Expected: FAIL because `highlightHelper.ts` does not exist yet.

- [ ] **Step 3: Implement `highlightHelper.ts`, `HighlightTextarea.tsx`, and wire into `VisualEditor.tsx`**

- `src/ui/features/editor/highlightHelper.ts`: implement `applyHighlightTransform()` using `matchHighlight` logic (detecting if `[selStart, selEnd]` falls inside or matches a `==[prefix:]...==` span on the same line, then toggling off / swapping prefix / wrapping).
- `src/ui/features/editor/HighlightTextarea.tsx`:
  - Renders the label + compact 3-button highlight group (Xanh lá / Vàng / Đỏ using `var(--hl-*-bg)`, `var(--hl-*-fg)`, `var(--hl-*-border)`) + subtle syntax hint (`==xanh==`, `==y:vàng==`, `==r:đỏ==`).
  - On button click (`onMouseDown` with `e.preventDefault()` so textarea doesn't lose selection): computes `applyHighlightTransform`, sets selection to `[replaceStart, replaceEnd]`, tries `document.execCommand('insertText', false, replacement)` to preserve native `Ctrl+Z` undo stack (falls back to `setRangeText` + `onChange`), then restores `[nextSelStart, nextSelEnd]` via `requestAnimationFrame`.
- `src/ui/features/editor/VisualEditor.tsx`: replace plain question `<textarea>` in `single`/`multi`, `fill`/`command`, `card` (front), `word-order`, and `translate` (`vi`) with `HighlightTextarea`.

- [ ] **Step 4: Run full verification suite**

Run: `npm test && npm run typecheck && npm run check:hex && npm run check:contrast`
Expected: All unit tests pass, TypeScript compiles cleanly, 0 hardcoded hex colors in `src/ui/`, all 16 themes pass WCAG contrast including the 3 highlight color pairs.

- [ ] **Step 5: Commit**

```bash
git add src/ui/features/editor/highlightHelper.ts src/ui/features/editor/HighlightTextarea.tsx src/ui/features/editor/VisualEditor.tsx test/highlight-helper.test.mjs
git commit -m "feat(editor): add 3-color quick highlight toolbar with undo support in VisualEditor"
```
