import type { HeadlessSession, PressCellIn, PressPlace } from "@openware/tool-sdk/headless";
import { type JSX, onCleanup, onMount } from "solid-js";
import { currentDocument, selection, setHeaderPage } from "../../../model/document.ts";
import { editedHeader, headerAround } from "../../../model/edited-header.ts";
import { type HeaderSide, isSameHeader } from "../../../model/header-place.ts";
import {
	characterUnder,
	headerSideAt,
	nearestCell,
	type PagePoint,
	placeAtPoint,
	placeInObject,
	type TableEdge,
	tableEdgeAt,
} from "../../../model/hit-test.ts";
import type { PlacedObject } from "../../../model/layout.ts";
import { linkAt } from "../../../model/links.ts";
import type { NoteKind } from "../../../model/note-place.ts";
import { noteMarkAfter } from "../../../model/notes.ts";
import { cellsApart, paragraphAt, sameWhere } from "../../../model/places.ts";
import type { PointerDrag } from "../../../model/pointer-drag.ts";
import { compareSpots, isEmpty, rangeOf, type TextSelection } from "../../../model/selection.ts";
import { shownLayout } from "../../../model/shown-layout.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { nearestArea } from "../logic/nearest-area.ts";

/** The point of a page under the pointer, or of the nearest page beside it. */
function pointUnder(surface: HTMLElement, event: MouseEvent): PagePoint | undefined {
	const sheets = [...surface.querySelectorAll<HTMLElement>("[data-page]")];
	const areas = sheets.map((sheet) => sheet.getBoundingClientRect());
	const nearest = nearestArea(areas, event.clientX, event.clientY);
	const area = areas[nearest];
	const page = Number(sheets[nearest]?.dataset.page);
	const width = shownLayout().pages[page]?.width;
	if (area === undefined || width === undefined) return undefined;
	const point = area.width / width;
	return { page, x: (event.clientX - area.left) / point, y: (event.clientY - area.top) / point };
}

/** The object under the pointer in the text that is edited, the outermost one where objects are inside others. */
function objectUnder(event: MouseEvent, page: number): PlacedObject | undefined {
	let found = event.target instanceof Element ? event.target.closest("[data-object]") : null;
	while (found?.parentElement?.closest("[data-object]")) {
		found = found.parentElement.closest("[data-object]");
	}
	const name = found?.getAttribute("data-object");
	const object = shownLayout().pages[page]?.objects.find(({ drawing }) => drawing.name === name);
	const around = object && headerAround(currentDocument(), object.anchored.paragraph.story.where);
	return isSameHeader(around, editedHeader()) ? object : undefined;
}

/** The place in the text under a point: in an object's text, or else in the body's or that of the header or footer that is edited. */
function placeAt(point: PagePoint, within: PlacedObject | undefined): PressPlace | undefined {
	if (within !== undefined) return placeInObject(within, point);
	return placeAtPoint(shownLayout(), point, editedHeader()?.side ?? "body");
}

/** The place in the link under a point, given the place nearest to it, or undefined where no link is. */
function placeInLink(point: PagePoint, nearest: PressPlace): PressPlace | undefined {
	const place = characterUnder(shownLayout(), nearest, point);
	if (place === undefined) return undefined;
	return linkAt(currentDocument(), place) === undefined ? undefined : place;
}

/** Whether a click follows the link it is on: one with Ctrl held, or Command on macOS. */
function followsLinks(event: MouseEvent): boolean {
	return event.button === 0 && !event.shiftKey && (event.ctrlKey || event.metaKey);
}

/** Whether a click on an object follows the link that the object has. */
function followsLinkOf(event: MouseEvent, { drawing }: PlacedObject): boolean {
	return drawing.link !== null && followsLinks(event);
}

function isSelected({ drawing }: PlacedObject): boolean {
	const selected = selection();
	return selected.kind === "objects" && selected.names.includes(drawing.name);
}

/** Whether a point is left of the page's text, where a click selects a line. */
function isInMargin(point: PagePoint, place: PressPlace): boolean {
	const margin = shownLayout().pages[point.page]?.margins.left ?? 0;
	return place.in === null && point.x < margin;
}

/** The unit that a click selects, or undefined where it puts the cursor. */
function unitOf(event: MouseEvent, isBesideLine: boolean): string | undefined {
	if (event.detail === 2) return "word";
	if (event.detail > 2) return "paragraph";
	if (event.ctrlKey || event.metaKey) return "sentence";
	return isBesideLine ? "line" : undefined;
}

/** The start of the selection, which Shift and a click and dragging keep. */
function selectionStart(): PressPlace | undefined {
	const selected = selection();
	if (selected.kind === "cells") return { in: selected.anchor, paragraph: 1, offset: 0 };
	return selected.kind === "text" ? { in: selected.in, ...selected.anchor } : undefined;
}

/** Selects the cells of a table from one to another. */
function selectCells(session: HeadlessSession, [from, to]: readonly [PressCellIn, PressCellIn]) {
	const corners = { ...from, toRow: to.row, toColumn: to.column };
	void session.run("table.select", { what: "cell", ...corners });
}

/** Selects from one place to another in the same text, or the cells between two in one table. */
function selectTo(session: HeadlessSession, from: PressPlace, to: PressPlace): void {
	const cells = cellsApart(from.in, to.in);
	if (cells !== undefined) selectCells(session, cells);
	if (!sameWhere(from.in, to.in)) return;
	const { in: where, paragraph, offset: start } = from;
	const range = { paragraph, start, to: to.paragraph, end: to.offset };
	void session.run("text.select", where === null ? range : { ...range, in: where });
}

/** Whether selected text holds a place. */
function holdsPlace(selected: TextSelection, place: PressPlace | undefined): boolean {
	if (place === undefined || isEmpty(selected) || !sameWhere(selected.in, place.in)) return false;
	const { paragraph, start, to, end } = rangeOf(selected);
	return (
		compareSpots({ paragraph, offset: start }, place) <= 0 &&
		compareSpots(place, { paragraph: to, offset: end }) <= 0
	);
}

/** Whether the right button leaves the selection as it is, for the menu to act on: selected cells, and an object or text that it is pressed on. */
function keepsSelection(
	event: MouseEvent,
	place: PressPlace | undefined,
	object: PlacedObject | undefined,
): boolean {
	const selected = selection();
	if (event.button !== 2) return false;
	if (selected.kind === "objects") return selected.names.includes(object?.drawing.name ?? "");
	return selected.kind === "cells" || holdsPlace(selected, place);
}

/** A header or footer of a page, by the place of that from 0. */
interface PageHeader {
	readonly side: HeaderSide;
	readonly page: number;
}

/** What the pointer has other features do. */
interface PointerHandlers {
	/** Follows the link at the cursor or on the selected object. */
	readonly onFollowLink: () => void;
	/** Goes from the mark of a note at the cursor to the note, or from a note's own mark back to the text. */
	readonly onShowNote: (kind: NoteKind) => void;
	readonly onEditHeader: (header: PageHeader) => void;
	/** Tells which header or footer the menu of the right button is for, or null for the text that is edited. */
	readonly onPointHeader: (header: PageHeader | null) => void;
	/** Starts what dragging a handle of a selected object does, or undefined where none is pressed. */
	readonly onPressHandle: (event: MouseEvent, point: PagePoint) => PointerDrag | undefined;
	/** Starts moving the selected text that a place is pressed on, or undefined where none is. `placeAt` finds the place in the texts under the pointer. */
	readonly onGrabText: (
		event: MouseEvent,
		place: PressPlace | undefined,
		placeAt: (point: PagePoint, event: MouseEvent) => PressPlace | undefined,
	) => PointerDrag | undefined;
	/** Starts moving the selected objects, or undefined where they cannot be moved. */
	readonly onGrabObject: (event: MouseEvent, point: PagePoint) => PointerDrag | undefined;
}

/** What the pointer does on the pages inside `surface`. */
class PointerSelection {
	private readonly surface: HTMLElement;
	private readonly session: HeadlessSession;
	private readonly handlers: PointerHandlers;
	/** Ends the dragging that is under way. */
	private dragging = new AbortController();

	constructor(surface: HTMLElement, session: HeadlessSession, handlers: PointerHandlers) {
		this.surface = surface;
		this.session = session;
		this.handlers = handlers;
	}

	press(event: MouseEvent): void {
		this.dragging.abort();
		const point = pointUnder(this.surface, event);
		if (point === undefined) return;
		const handle = this.handlers.onPressHandle(event, point);
		if (handle === undefined) this.pressPage(event, point);
		else this.follow(handle);
	}

	stop(): void {
		this.dragging.abort();
	}

	private pressPage(event: MouseEvent, point: PagePoint): void {
		const object = objectUnder(event, point.page);
		if (this.leavesText(event, point, object)) return;
		const place = placeAt(point, object);
		if (keepsSelection(event, place, object)) return;
		if (this.pressTable(event, point, object)) return;
		if (place !== undefined) this.pressText(event, point, { place, object });
		else if (object !== undefined) this.pressObject(event, point, object);
	}

	/** Leaves the text that is edited where the pointer asks for another. Tells whether the pointer is on another one, so that the cursor stays. */
	private leavesText(event: MouseEvent, point: PagePoint, object?: PlacedObject): boolean {
		const { page } = point;
		const side = headerSideAt(shownLayout(), point);
		const header = side && { side, page };
		const isDouble = event.button === 0 && event.detail === 2;
		this.handlers.onPointHeader(null);
		if (editedHeader() !== undefined) return this.leavesHeader(header, isDouble, object);
		if (header === undefined || object !== undefined) return false;
		// A table at the top of the text has the edge that selects its columns above that.
		if (tableEdgeAt(shownLayout(), point) !== undefined) return false;
		if (event.button === 2) this.handlers.onPointHeader(header);
		if (isDouble) this.handlers.onEditHeader(header);
		return true;
	}

	/** Turns from the header that is edited to another one, or on a double-click back to the body. */
	private leavesHeader(
		to: PageHeader | undefined,
		isDouble: boolean,
		object?: PlacedObject,
	): boolean {
		if (to === undefined) {
			if (isDouble) void this.session.run("header.close");
			return isDouble || object === undefined;
		}
		const shown = shownLayout().pages[to.page]?.[to.side].place;
		const isEdited = isSameHeader(shown, editedHeader());
		if (isEdited) setHeaderPage(to.page);
		else this.handlers.onEditHeader(to);
		return !isEdited;
	}

	/** Puts the cursor in the link under the pointer and follows it, or leaves that to the menu of the right button. Tells whether it did either. */
	private pressLink(event: MouseEvent, point: PagePoint, nearest: PressPlace): boolean {
		if (event.button !== 2 && !followsLinks(event)) return false;
		const place = placeInLink(point, nearest);
		if (place === undefined) return false;
		void this.session.run("text.place", { ...place });
		if (event.button === 0) this.handlers.onFollowLink();
		return true;
	}

	/** Follows the mark of a note that is double-clicked. Tells whether one was. */
	private pressNoteMark(event: MouseEvent, point: PagePoint, nearest: PressPlace): boolean {
		if (event.button !== 0 || event.detail !== 2) return false;
		const place = characterUnder(shownLayout(), nearest, point);
		if (place === undefined) return false;
		const kind = noteMarkAfter(paragraphAt(currentDocument(), place), place.offset);
		if (kind === undefined) return false;
		void this.session.run("text.place", { ...place });
		this.handlers.onShowNote(kind);
		return true;
	}

	/** Selects the row or column of the text's tables that the pointer is beside. Tells whether there is one. */
	private pressTable(event: MouseEvent, point: PagePoint, object?: PlacedObject): boolean {
		const edge = object === undefined ? tableEdgeAt(shownLayout(), point) : undefined;
		if (edge !== undefined) this.pressEdge(event, edge, point);
		return edge !== undefined;
	}

	/** Follows what is at a place in the text, or puts the cursor there or selects around it. */
	private pressText(
		event: MouseEvent,
		point: PagePoint,
		{ place, object }: { place: PressPlace; object: PlacedObject | undefined },
	): void {
		if (this.pressLink(event, point, place) || this.pressNoteMark(event, point, place)) return;
		if (this.pressSelected(event, point, place)) return;
		this.clickText(event, place, object === undefined && isInMargin(point, place));
		if (event.button === 0 && event.detail === 1) this.startDragging(object);
	}

	/** Moves the selected text as far as the pointer is dragged, where that is pressed on. A click on it puts the cursor there once the button is let go. Tells whether it was pressed on. */
	private pressSelected(event: MouseEvent, point: PagePoint, nearest: PressPlace): boolean {
		const pressed = characterUnder(shownLayout(), nearest, point);
		const drag = this.handlers.onGrabText(event, pressed, (to, moved) =>
			placeAt(to, objectUnder(moved, to.page)),
		);
		if (drag === undefined) return false;
		const drop = () => {
			const isDragged = drag.drop?.() ?? false;
			if (!isDragged) this.clickText(event, nearest, false);
			return isDragged;
		};
		this.follow({ ...drag, drop });
		return true;
	}

	private clickText(event: MouseEvent, place: PressPlace, isBesideLine: boolean): void {
		const unit = unitOf(event, isBesideLine);
		const from = event.shiftKey ? selectionStart() : undefined;
		if (from !== undefined) selectTo(this.session, from, place);
		else if (unit === undefined) void this.session.run("text.place", { ...place });
		else void this.session.run("select.unit", { ...place, unit });
	}

	/** Selects an object, and moves it as far as the pointer is dragged. A click on one of the selected objects waits for the button to be let go, as a drag moves them all. */
	private pressObject(event: MouseEvent, point: PagePoint, object: PlacedObject): void {
		const wasSelected = isSelected(object);
		const drag = this.handlers.onGrabObject(event, point);
		const waits = drag !== undefined && wasSelected && !followsLinkOf(event, object);
		if (!waits) this.clickObject(event, object);
		if (drag === undefined) return;
		const drop = () => {
			const isDragged = drag.drop?.() ?? false;
			if (!isDragged && waits) this.clickObject(event, object);
			return isDragged;
		};
		this.follow({ ...drag, drop });
	}

	private clickObject(event: MouseEvent, object: PlacedObject): void {
		const follows = followsLinkOf(event, object);
		const adds = !follows && (event.shiftKey || event.ctrlKey || event.metaKey);
		const mode = adds ? "toggle" : "single";
		void this.session.run("object.select", { objects: [object.drawing.name], mode });
		if (follows) this.handlers.onFollowLink();
	}

	/** Selects the row or column beside the pointer, and as many as it is dragged along. */
	private pressEdge(event: MouseEvent, { unit, cell }: TableEdge, pressed: PagePoint): void {
		const { table, row, column } = cell;
		const selectAlong = (point: PagePoint) => {
			const to = nearestCell(shownLayout(), table, point) ?? cell;
			const corners = { row, column, toRow: to.row, toColumn: to.column };
			void this.session.run("table.select", { what: unit, table: table.number, ...corners });
		};
		selectAlong(pressed);
		if (event.button === 0) this.follow({ move: selectAlong });
	}

	/** Selects as far as the pointer goes, inside one object or in the body. */
	private startDragging(within: PlacedObject | undefined): void {
		const from = selectionStart();
		this.follow({
			move: (point) => {
				const to = placeAt(point, within);
				if (from !== undefined && to !== undefined) selectTo(this.session, from, to);
			},
		});
	}

	/** Tells a drag each point that the pointer goes to until its button is let go, or Escape cancels it. */
	private follow(drag: PointerDrag): void {
		this.dragging = new AbortController();
		const { signal } = this.dragging;
		const onMove = (event: MouseEvent) => {
			const point = pointUnder(this.surface, event);
			if (point !== undefined) drag.move(point, event);
		};
		const onUp = () => {
			this.stop();
			drag.drop?.();
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || drag.cancel === undefined) return;
			event.preventDefault();
			event.stopPropagation();
			this.stop();
			drag.cancel();
		};
		document.addEventListener("mousemove", onMove, { signal });
		document.addEventListener("mouseup", onUp, { signal });
		document.addEventListener("keydown", onKey, { signal, capture: true });
	}
}

/** Puts the cursor where the pages, its children, are clicked, and selects text and objects with the pointer. */
export function PointerSurface(
	props: PointerHandlers & { session: HeadlessSession; children: JSX.Element },
) {
	let surface: HTMLDivElement | undefined;
	let pointer: PointerSelection | undefined;
	onMount(() => {
		if (surface === undefined) return;
		pointer = new PointerSelection(surface, props.session, props);
	});
	onCleanup(() => pointer?.stop());
	const onMouseDown = (event: MouseEvent) => {
		event.preventDefault();
		focusDocument();
		pointer?.press(event);
	};
	return (
		<div ref={surface} role="none" onMouseDown={onMouseDown}>
			{props.children}
		</div>
	);
}
