from openware_harness.similarity.fingerprint import Fingerprints, fingerprint


def added(path: str, text: str, first_line: int = 1) -> dict[str, list[tuple[int, str]]]:
    return {path: [(first_line + i, line) for i, line in enumerate(text.splitlines())]}


def prints(path: str, text: str) -> Fingerprints:
    return fingerprint(added(path, text))


PAGES_ORIGINAL = """\
import type { PageRef } from "../state.ts";

export interface PageRange {
    start: number;
    end: number;
}

/** Moves the selected pages so they start at the target index, keeping their order. */
export function movePages(
    pages: readonly PageRef[],
    selected: ReadonlySet<number>,
    target: number,
): PageRef[] {
    const moving = pages.filter((_, index) => selected.has(index));
    const staying = pages.filter((_, index) => !selected.has(index));
    const before = pages.slice(0, target).filter((_, index) => !selected.has(index)).length;
    return [...staying.slice(0, before), ...moving, ...staying.slice(before)];
}

/** Parses a range list such as "1-3, 5" into zero-based page indices. */
export function parseRanges(input: string, pageCount: number): number[] | null {
    const indices: number[] = [];
    for (const part of input.split(",")) {
        const trimmed = part.trim();
        if (trimmed === "") continue;
        const match = /^(\\d+)(?:-(\\d+))?$/.exec(trimmed);
        if (match === null) return null;
        const start = Number(match[1]);
        const end = match[2] === undefined ? start : Number(match[2]);
        if (start < 1 || end > pageCount || start > end) return null;
        for (let page = start; page <= end; page += 1) {
            indices.push(page - 1);
        }
    }
    return indices;
}

/** Rotates the selected pages clockwise by `degrees`. */
export function rotatePages(
    pages: readonly PageRef[],
    selected: ReadonlySet<number>,
    degrees: number,
): PageRef[] {
    return pages.map((page, index) => {
        if (!selected.has(index)) return page;
        const rotation = (page.rotation + degrees + 360) % 360;
        return { ...page, rotation };
    });
}
"""

PAGES_RENAMED = """\
import type {PageItem} from '../model.ts'
export interface Span { from: number; to: number }

// Reorders the picked sheets to begin at the destination.
export function shiftSheets(sheets: readonly PageItem[],
  picked: ReadonlySet<number>, dest: number): PageItem[] {
  const moved = sheets.filter((_, i) => picked.has(i))
  const kept = sheets.filter((_, i) => !picked.has(i))
  const offset = sheets
    .slice(0, dest)
    .filter((_, i) => !picked.has(i)).length
  return [
    ...kept.slice(0, offset),
    ...moved,
    ...kept.slice(offset),
  ]
}

export function readSpans(text: string, total: number): number[] | null
{
  const out: number[] = []
  for (const chunk of text.split(',')) {
    const clean = chunk.trim()
    if (clean === '') continue
    const m = /^(\\d+)(?:-(\\d+))?$/.exec(clean)
    if (m === null) return null
    const lo = Number(m[1])
    const hi = m[2] === undefined
      ? lo
      : Number(m[2])
    if (lo < 1 || hi > total || lo > hi) return null
    for (let n = lo; n <= hi; n += 1) { out.push(n - 1) }
  }
  return out
}

export function turnSheets(sheets: readonly PageItem[], picked: ReadonlySet<number>,
  angle: number,): PageItem[] {
  return sheets.map((sheet, i) => {
    if (!picked.has(i)) return sheet
    const turn = (sheet.turn + angle + 360) % 360
    return {...sheet, turn,}
  })
}
"""

PAGES_EDITED = """\
import type { PageItem } from "../model.ts";

export interface Span {
    from: number;
    to: number;
}

export function shiftSheets(
    sheets: readonly PageItem[],
    picked: ReadonlySet<number>,
    dest: number,
): PageItem[] {
    const kept = sheets.filter((_, i) => !picked.has(i));
    const moved = sheets.filter((_, i) => picked.has(i));
    const offset = sheets.slice(0, dest).filter((_, i) => !picked.has(i)).length;
    return [...kept.slice(0, offset), ...moved, ...kept.slice(offset)];
}

export function readSpans(text: string, total: number): number[] | null {
    const out: number[] = [];
    for (const chunk of text.split(",")) {
        const clean = chunk.trim();
        if (clean === "") continue;
        const m = /^(\\d+)(?:-(\\d+))?$/.exec(clean);
        if (m === null) return null;
        const lo = Number(m[1]);
        const hi = m[2] === undefined ? lo : Number(m[2]);
        if (lo < 1 || hi > total || lo > hi) return null;
        for (let n = lo; n <= hi; n += 1) {
            out.push(n - 1);
        }
    }
    console.debug("parsed spans", out.length);
    return out;
}

export function turnSheets(
    sheets: readonly PageItem[],
    picked: ReadonlySet<number>,
    angle: number,
): PageItem[] {
    return sheets.map((sheet, i) => {
        if (!picked.has(i)) return sheet;
        const turn = (sheet.turn + angle + 720) % 360;
        return { ...sheet, turn };
    });
}
"""

LABEL_LOOP = """\
/** Formats zero-based page indices as a compact label such as "1-3, 5". */
export function formatPageRanges(indices: readonly number[]): string {
    const sorted = [...new Set(indices)].sort((a, b) => a - b);
    const parts: string[] = [];
    let i = 0;
    while (i < sorted.length) {
        let j = i;
        while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) {
            j += 1;
        }
        parts.push(i === j ? `${sorted[i] + 1}` : `${sorted[i] + 1}-${sorted[j] + 1}`);
        i = j + 1;
    }
    return parts.join(", ");
}
"""

LABEL_REDUCE = """\
interface Run {
    first: number;
    last: number;
}

function toRuns(pages: number[]): Run[] {
    return pages.reduce<Run[]>((runs, page) => {
        const current = runs.at(-1);
        if (current && page === current.last + 1) {
            current.last = page;
        } else if (!current || page > current.last) {
            runs.push({ first: page, last: page });
        }
        return runs;
    }, []);
}

function label(run: Run): string {
    return run.first === run.last ? String(run.first + 1) : `${run.first + 1}-${run.last + 1}`;
}

/** Describes the selected pages, e.g. "1-3, 5", for the toolbar. */
export function describeSelection(selection: Iterable<number>): string {
    const ordered = Array.from(selection).sort((x, y) => x - y);
    return toRuns(ordered).map(label).join(", ");
}
"""

GRID_ORIGINAL = """\
import { For, Show } from "solid-js";
import type { PageRef } from "../state.ts";
import "./page-grid.css";

export function PageGrid(props: {
    pages: readonly PageRef[];
    selected: ReadonlySet<number>;
    onToggle: (index: number) => void;
    onRotate: () => void;
}) {
    const count = () => props.selected.size;

    return (
        <section class="page-grid" aria-label="Pages">
            <header class="page-grid__toolbar">
                <span>
                    {count()} of {props.pages.length} selected
                </span>
                <button type="button" onClick={() => props.onRotate()} disabled={count() === 0}>
                    Rotate
                </button>
            </header>
            <Show when={props.pages.length > 0} fallback={<p>Open a PDF to see its pages.</p>}>
                <ol class="page-grid__list">
                    <For each={props.pages}>
                        {(page, index) => (
                            <li>
                                <button
                                    type="button"
                                    class="page-grid__page"
                                    aria-pressed={props.selected.has(index())}
                                    onClick={() => props.onToggle(index())}
                                >
                                    <img src={page.thumbnail} alt={`Page ${index() + 1}`} />
                                </button>
                            </li>
                        )}
                    </For>
                </ol>
            </Show>
        </section>
    );
}
"""

GRID_RENAMED = """\
import {For, Show} from 'solid-js'
import type {Sheet} from '../store.ts'
import './sheet-board.css'

export function SheetBoard(p: {pages: readonly Sheet[], chosen: ReadonlySet<number>,
  onFlip: (i: number) => void, onTurn: () => void,}) {
  const total = () => p.chosen.size
  return (
    <section class='sheet-board' aria-label='Sheets'>
      <header class='sheet-board__bar'>
        <span>{total()} of {p.pages.length} chosen</span>
        <button type='button' onClick={() => p.onTurn()} disabled={total() === 0}>Turn</button>
      </header>
      <Show when={p.pages.length > 0} fallback={<p>Load a file to view the sheets.</p>}>
        <ol class='sheet-board__items'>
          <For each={p.pages}>{(sheet, n) => (
            <li>
              <button type='button' class='sheet-board__sheet' aria-pressed={p.chosen.has(n())}
                onClick={() => p.onFlip(n())}>
                <img src={sheet.preview} alt={`Sheet ${n() + 1}`} />
              </button>
            </li>
          )}</For>
        </ol>
      </Show>
    </section>
  )
}
"""

PICKER_INDEPENDENT = """\
import { createMemo, Index } from "solid-js";
import type { PageRef } from "../state.ts";

interface PagePickerProps {
    pages: PageRef[];
    selection: number[];
    setSelection: (next: number[]) => void;
}

export function PagePicker(props: PagePickerProps) {
    const selected = createMemo(() => new Set(props.selection));

    function toggle(index: number) {
        if (selected().has(index)) {
            props.setSelection(props.selection.filter((i) => i !== index));
        } else {
            props.setSelection([...props.selection, index]);
        }
    }

    const summary = () =>
        props.selection.length === 0 ? "No pages selected" : `${props.selection.length} selected`;

    return (
        <div class="page-picker">
            <p class="page-picker__summary">{summary()}</p>
            <div class="page-picker__grid" role="listbox" aria-multiselectable="true">
                <Index each={props.pages}>
                    {(page, index) => (
                        <div
                            role="option"
                            tabIndex={0}
                            aria-selected={selected().has(index)}
                            onClick={() => toggle(index)}
                            onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") toggle(index);
                            }}
                        >
                            <img src={page().thumbnail} alt="" />
                            <span>{index + 1}</span>
                        </div>
                    )}
                </Index>
            </div>
        </div>
    );
}
"""

RUST_ORIGINAL = """\
use std::ops::RangeInclusive;

/// Parses "1-3,5" into inclusive one-based page ranges.
pub fn parse_ranges(input: &str, page_count: u32) -> Result<Vec<RangeInclusive<u32>>, String> {
    let mut ranges = Vec::new();
    for part in input.split(',') {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        let (start, end) = match part.split_once('-') {
            Some((a, b)) => (parse_page(a)?, parse_page(b)?),
            None => {
                let page = parse_page(part)?;
                (page, page)
            }
        };
        if start == 0 || end > page_count || start > end {
            return Err(format!("range {part} is outside 1-{page_count}"));
        }
        ranges.push(start..=end);
    }
    Ok(ranges)
}

fn parse_page<'a>(text: &'a str) -> Result<u32, String> {
    text.trim().parse::<u32>().map_err(|err| format!("bad page number {text:?}: {err}"))
}
"""

RUST_RENAMED = """\
use std::ops::RangeInclusive as Span;

pub fn read_spans(src: &str, limit: u32)
    -> Result<Vec<Span<u32>>, String>
{
    let mut out = Vec::new();
    for piece in src.split(',') {
        let piece = piece.trim();
        if piece.is_empty() { continue; }
        let (lo, hi) = match piece.split_once('-') {
            Some((x, y)) => (number(x)?, number(y)?),
            None => { let n = number(piece)?; (n, n) }
        };
        if lo == 0 || hi > limit || lo > hi {
            return Err(format!(r"span {piece} exceeds {limit}"));
        }
        out.push(lo..=hi);
    }
    Ok(out)
}

fn number<'s>(raw: &'s str) -> Result<u32, String> {
    raw.trim()
        .parse::<u32>()
        .map_err(|e| format!("not a page: {e}"))
}
"""

CSS_ORIGINAL = """\
.page-grid__list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: var(--openware-space-3);
    padding: 0;
    list-style: none;
}

.page-grid__page[aria-pressed="true"] {
    outline: 2px solid var(--openware-focus);
    outline-offset: 2px;
}
"""

CSS_UNRELATED = """\
.merge-panel__actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    margin-block-start: var(--openware-space-4);
}

.merge-panel__file:hover {
    background: var(--openware-surface-raised);
    cursor: grab;
}
"""
