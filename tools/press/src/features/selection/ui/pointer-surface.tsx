import type { HeadlessSession, PressCellIn, PressPlace } from "@openware/tool-sdk/headless";
import { type JSX, onCleanup, onMount } from "solid-js";
import { currentDocument, selection, setHeaderPage } from "../../../model/document.ts";
import { draggedPlaces } from "../../../model/dragged-places.ts";
import { holdsObject } from "../../../model/drawing.ts";
import { dropCapOf } from "../../../model/drop-cap.ts";
import { editedHeader, headerAround } from "../../../model/edited-header.ts";
import { type HeaderSide, isSameHeader } from "../../../model/header-place.ts";
import { highlighter } from "../../../model/highlighter.ts";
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
import type { PlacedLine, PlacedObject } from "../../../model/layout.ts";
import { linkAt } from "../../../model/links.ts";
import type { NoteKind } from "../../../model/note-place.ts";
import { noteMarkAfter } from "../../../model/notes.ts";
import { option } from "../../../model/options.ts";
import { pageCrop } from "../../../model/page-crop.ts";
import { holdPainter, painter, releasePainter } from "../../../model/painter.ts";
import { cellsApart, objectAround, paragraphAt, sameWhere } from "../../../model/places.ts";
import type { PointerDrag } from "../../../model/pointer-drag.ts";
import {
	compareSpots,
	cursorPlace,
	isEmpty,
	rangeOf,
	type TextSelection,
} from "../../../model/selection.ts";
import { shownLayout } from "../../../model/shown-layout.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { nearestArea } from "../logic/nearest-area.ts";

/** Where the part of a page that shows is in the window, given where all of it is. */
function shownPart({ left, right, top, bottom, height }: DOMRect, number: number) {
	const page = shownLayout().pages[number];
	if (page === undefined) return { left, right, top, bottom };
	const { above, below } = pageCrop(page);
	const point = height / page.height;
	return { left, right, top: top + above * point, bottom: bottom - below * point };
}

/** The point of a page under the pointer, or of the nearest page beside it. */
function pointUnder(surface: HTMLElement, event: MouseEvent): PagePoint | undefined {
	const sheets = [...surface.querySelectorAll<HTMLElement>("[data-page]")];
	const areas = sheets.map((sheet) => sheet.getBoundingClientRect());
	const shown = areas.map((each, at) => shownPart(each, Number(sheets[at]?.dataset.page)));
	const nearest = nearestArea(shown, event.clientX, event.clientY);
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

/** The object under the pointer that no group holds the parts of, such as a shape inside a group. */
function innermostUnder({ target }: MouseEvent): string | undefined {
	const found = target instanceof Element ? target.closest("[data-object]") : null;
	return found?.getAttribute("data-object") ?? undefined;
}

/** Whether an object is a group that its own parts are chosen in: one of them is selected, or has the cursor in its text. */
function isEntered({ drawing }: PlacedObject): boolean {
	const selected = selection();
	const isPart = (name: string | undefined) => name !== drawing.name && holdsObject(drawing, name);
	if (selected.kind === "objects") return selected.names.some(isPart);
	return isPart(objectAround(cursorPlace(selected)?.in ?? null));
}

/** The name of what a press on an object is for: the object, or the part under the pointer of a group that is entered. */
function pressedName(event: MouseEvent, object: PlacedObject): string {
	const { name } = object.drawing;
	return isEntered(object) ? (innermostUnder(event) ?? name) : name;
}

/** The name of what a click on an object selects. A second click on a selected group selects the part under the pointer. */
function clickedName(event: MouseEvent, object: PlacedObject, adds: boolean): string {
	const name = pressedName(event, object);
	const isAgain = event.button === 0 && !adds && isSelected(name);
	return isAgain ? (innermostUnder(event) ?? name) : name;
}

/** The object whose text a press may go to: one alone, or the part of a group that is selected or edited already. The others are selected first. */
function textHolder(
	event: MouseEvent,
	object: PlacedObject,
): Pick<PlacedObject, "lines"> | undefined {
	const { drawing, lines } = object;
	if (drawing.kind !== "group") return object;
	const part = innermostUnder(event);
	const selected = selection();
	const around = objectAround(cursorPlace(selected)?.in ?? null);
	const isOpen = part !== undefined && (isSelected(part) || holdsObject(drawing, around));
	if (!isOpen || part === drawing.name) return undefined;
	const isOwn = ({ box }: PlacedLine) => objectAround(box.block.story.where) === part;
	return { lines: lines.filter(isOwn) };
}

/** The place in the text under a point: in an object's text, or else in the body's or that of the header or footer that is edited. */
function placeAt(
	point: PagePoint,
	within: Pick<PlacedObject, "lines"> | undefined,
): PressPlace | undefined {
	if (within !== undefined) return placeInObject(within, point);
	return placeAtPoint(shownLayout(), point, editedHeader()?.side ?? "body");
}

/** The place in the text that a press is on, or undefined where it is for an object. */
function placeUnder(
	event: MouseEvent,
	point: PagePoint,
	object: PlacedObject | undefined,
): PressPlace | undefined {
	if (object === undefined) return placeAt(point, undefined);
	const holder = textHolder(event, object);
	return holder && placeAt(point, holder);
}

/** The place in the link under a point, given the place nearest to it, or undefined where no link is. */
function placeInLink(point: PagePoint, nearest: PressPlace): PressPlace | undefined {
	const place = characterUnder(shownLayout(), nearest, point);
	if (place === undefined) return undefined;
	return linkAt(currentDocument(), place) === undefined ? undefined : place;
}

/** The place in the drop cap under a point, given the place nearest to it, or undefined where none is. */
function placeInDropCap(point: PagePoint, nearest: PressPlace): PressPlace | undefined {
	const place = characterUnder(shownLayout(), nearest, point);
	if (place === undefined || place.in !== null) return undefined;
	const cap = dropCapOf(paragraphAt(currentDocument(), place).element);
	return cap !== undefined && place.offset < cap.end ? place : undefined;
}

/** Whether a click follows the link it is on: one with Ctrl held, or Command on macOS, or any where the options ask for no key. */
function followsLinks(event: MouseEvent): boolean {
	const hasKey = event.ctrlKey || event.metaKey || !option("ctrlClickLinks");
	return event.button === 0 && !event.shiftKey && hasKey;
}

/** Whether a click on an object follows the link that the object has. */
function followsLinkOf(event: MouseEvent, { drawing }: PlacedObject): boolean {
	return drawing.link !== null && followsLinks(event);
}

function isSelected(name: string): boolean {
	const selected = selection();
	return selected.kind === "objects" && selected.names.includes(name);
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

/** Selects once more what the pointer has selected, which Format Painter or the highlighter pen then formats as a whole. */
function selectAgain(session: HeadlessSession): void {
	const selected = selection();
	if (selected.kind === "objects") {
		void session.run("object.select", { objects: [...selected.names] });
	} else if (selected.kind === "cells") {
		selectCells(session, [selected.anchor, selected.head]);
	} else if (isEmpty(selected)) {
		void session.run("text.place", { in: selected.in, ...selected.head });
	} else {
		const { in: where, anchor, head } = selected;
		selectTo(session, { in: where, ...anchor }, { in: where, ...head });
	}
}

/** Has Format Painter and the highlighter pen wait until the button that is pressed is let go. Only the left one selects something to paint. */
function paintOnRelease(session: HeadlessSession): void {
	if (painter() === "off" && highlighter() === null) return;
	holdPainter();
	const onUp = ({ button }: MouseEvent) => {
		if (releasePainter() && button === 0) selectAgain(session);
	};
	document.addEventListener("mouseup", onUp, { once: true });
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
	if (selected.kind === "objects")
		return object !== undefined && isSelected(pressedName(event, object));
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
		paintOnRelease(this.session);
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
		const place = placeUnder(event, point, object);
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

	/** Puts the cursor in the drop cap under the pointer, whose menu the right button opens. Tells whether it did. */
	private pressDropCap(event: MouseEvent, point: PagePoint, nearest: PressPlace): boolean {
		const place = event.button === 2 ? placeInDropCap(point, nearest) : undefined;
		if (place !== undefined) void this.session.run("text.place", { ...place });
		return place !== undefined;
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
		if (this.pressDropCap(event, point, place)) return;
		if (this.pressSelected(event, point, place)) return;
		const isBeside = isInMargin(point, place) && placeInDropCap(point, place) === undefined;
		this.clickText(event, place, object === undefined && isBeside);
		if (event.button === 0 && event.detail === 1) this.startDragging(object);
	}

	/** Moves the selected text as far as the pointer is dragged, where that is pressed on and no highlighter pen draws over it. A click on it puts the cursor there once the button is let go. Tells whether it was pressed on. */
	private pressSelected(event: MouseEvent, point: PagePoint, nearest: PressPlace): boolean {
		if (highlighter() !== null) return false;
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
		const wasSelected = isSelected(pressedName(event, object));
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
		void this.session.run("object.select", { objects: [clickedName(event, object, adds)], mode });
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
				if (from === undefined || to === undefined) return;
				selectTo(this.session, ...draggedPlaces(from, to, point));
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
