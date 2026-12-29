import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { type Command, type Commands, pageAt } from "../../model/command.ts";
import { arrangePages, pages, selection } from "../../model/document.ts";
import { dropSide } from "./logic/drop-side.ts";
import { movePages } from "./logic/move-pages.ts";
import { shiftPage } from "./logic/shift-page.ts";

type Session = HeadlessSession<PdfState>;

const SIDES: readonly unknown[] = ["before", "after"];

/** The command each arrow key runs with Alt on a page. */
const KEYS: Readonly<Record<string, string>> = {
	ArrowLeft: "pages.move-earlier",
	ArrowUp: "pages.move-earlier",
	ArrowRight: "pages.move-later",
	ArrowDown: "pages.move-later",
};

const [focusedId, setFocusedId] = createSignal<string | null>(null);
let dragged: string | null = null;

/** The position of page `id`, counting from 1, or 0 when it is not in the document. */
function positionOf(id: string | null | undefined): number {
	return pages().findIndex((page) => page.id === id) + 1;
}

/** The position of the page with the keyboard focus, counting from 1, or null when none has it. */
export function focusedPosition(): number | null {
	return positionOf(focusedId()) || null;
}

/** Moves the page at `from` before or after the page at `to`, as dropping it on that page's left
 * or right half does, with every selected page when it is selected. */
function movePage({ from, to, side }: Readonly<Record<string, unknown>>): void {
	if (!SIDES.includes(side)) throw new Error(`${String(side)} is not a side of a page.`);
	const moved = pageAt(from).id;
	const target = pageAt(to).id;
	const chosen = selection();
	const moving = chosen.has(moved) ? chosen : new Set([moved]);
	arrangePages((current) => movePages(current, moving, target, side === "after"));
}

/** Moves the focused page `step` places; it is disabled while no page has the focus. */
function shiftFocused(step: number): Command {
	return {
		run: () => arrangePages((current) => shiftPage(current, focusedId() ?? "", step)),
		disabled: () => focusedPosition() === null,
	};
}

/** Moving pages as dragging them does, and moving the focused page one place with the keyboard. */
export const commands: Commands = {
	"pages.move": { run: movePage },
	"pages.focus": {
		run({ position }) {
			setFocusedId(pageAt(position).id);
		},
	},
	"pages.move-later": shiftFocused(1),
	"pages.move-earlier": shiftFocused(-1),
};

/** Where a dragged page would go: beside the page at `position`, on `side` of it, and that edge of
 * its tile in the window. */
export interface DropSpot {
	position: number;
	side: "before" | "after";
	edge: number;
	top: number;
	height: number;
}

/** The tile of the page that `target` is in, or null outside the pages. */
export function tileOf(target: EventTarget | null): HTMLElement | null {
	return target instanceof Element ? target.closest<HTMLElement>("[data-page-id]") : null;
}

/** Where a page dropped on `tile` with the pointer at `x` would go. */
export function spotOn(tile: HTMLElement, x: number): DropSpot {
	const { left, right, top, width, height } = tile.getBoundingClientRect();
	const side = dropSide(x, left, width);
	const edge = side === "before" ? left : right;
	return { position: positionOf(tile.dataset.pageId), side, edge, top, height };
}

/** Moves the page `id` to `spot`; dropped on itself, it stays where it is. */
export function dropAt(id: string, spot: DropSpot, session: Session): void {
	const from = positionOf(id);
	if (from === 0 || from === spot.position) return;
	void session.run("pages.move", { from, to: spot.position, side: spot.side });
}

/** Starts dragging a page. */
function startDrag(event: DragEvent): void {
	dragged = tileOf(event.target)?.dataset.pageId ?? null;
	if (dragged === null || !event.dataTransfer) return;
	event.dataTransfer.setData("text/plain", dragged);
	event.dataTransfer.effectAllowed = "move";
}

/** Lets a dragged page be dropped on another page. */
function allowDrop(event: DragEvent): void {
	if (dragged === null || tileOf(event.target) === null) return;
	event.preventDefault();
	if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
}

/** Moves the dragged page before the page under the pointer, or after it on its right half. */
function dropPage(event: DragEvent, session: Session): void {
	const tile = tileOf(event.target);
	const id = dragged;
	dragged = null;
	if (tile === null || id === null) return;
	event.preventDefault();
	dropAt(id, spotOn(tile, event.clientX), session);
}

/** Alt and an arrow key moves the focused page one place, and it keeps the focus. */
function movePageByKey(event: KeyboardEvent, session: Session): void {
	const command = KEYS[event.key];
	const tile = tileOf(event.target);
	if (!event.altKey || command === undefined || tile === null) return;
	event.preventDefault();
	void session.run(command);
	tile.focus();
}

function focusPage(event: FocusEvent, session: Session): void {
	const position = positionOf(tileOf(event.target)?.dataset.pageId);
	if (position > 0) void session.run("pages.focus", { position });
}

/** Takes the focus from the pages when it leaves them. */
function blurPage(event: FocusEvent): void {
	if (tileOf(event.relatedTarget) === null) setFocusedId(null);
}

/** The Pages list's handlers for moving pages, which run their commands through `session`. */
export function arrangeHandlers(session: Session) {
	return {
		onDragStart: startDrag,
		onDragOver: allowDrop,
		onDrop: (event: DragEvent) => dropPage(event, session),
		onKeyDown: (event: KeyboardEvent) => movePageByKey(event, session),
		onFocusIn: (event: FocusEvent) => focusPage(event, session),
		onFocusOut: blurPage,
	};
}
