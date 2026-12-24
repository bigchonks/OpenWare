import type { HeadlessSession, PressCellIn, PressPlace } from "@openware/tool-sdk/headless";
import { type JSX, onCleanup, onMount } from "solid-js";
import { currentDocument, selection } from "../../../model/document.ts";
import {
	characterUnder,
	nearestCell,
	type PagePoint,
	placeAtPoint,
	placeInObject,
	type TableEdge,
	tableEdgeAt,
} from "../../../model/hit-test.ts";
import type { PlacedObject } from "../../../model/layout.ts";
import { linkAt } from "../../../model/links.ts";
import { cellsApart, sameWhere } from "../../../model/places.ts";
import { compareSpots, isEmpty, rangeOf, type TextSelection } from "../../../model/selection.ts";
import { currentLayout } from "../../../model/state.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { nearestArea } from "../logic/nearest-area.ts";

/** The point of a page under the pointer, or of the nearest page beside it. */
function pointUnder(surface: HTMLElement, event: MouseEvent): PagePoint | undefined {
	const areas = [...surface.querySelectorAll<HTMLElement>("[data-page]")].map((page) =>
		page.getBoundingClientRect(),
	);
	const page = nearestArea(areas, event.clientX, event.clientY);
	const area = areas[page];
	const width = currentLayout().pages[page]?.width;
	if (area === undefined || width === undefined) return undefined;
	const point = area.width / width;
	return { page, x: (event.clientX - area.left) / point, y: (event.clientY - area.top) / point };
}

/** The object under the pointer, the outermost one where objects are inside others. */
function objectUnder(event: MouseEvent, page: number): PlacedObject | undefined {
	let found = event.target instanceof Element ? event.target.closest("[data-object]") : null;
	while (found?.parentElement?.closest("[data-object]")) {
		found = found.parentElement.closest("[data-object]");
	}
	const name = found?.getAttribute("data-object");
	return currentLayout().pages[page]?.objects.find(({ drawing }) => drawing.name === name);
}

/** The place in the text under a point: in an object's text, or else in the body's. */
function placeAt(point: PagePoint, within: PlacedObject | undefined): PressPlace | undefined {
	if (within !== undefined) return placeInObject(within, point);
	return placeAtPoint(currentLayout(), point);
}

/** The place in the link under a point, given the place nearest to it, or undefined where no link is. */
function placeInLink(point: PagePoint, nearest: PressPlace): PressPlace | undefined {
	const place = characterUnder(currentLayout(), nearest, point);
	if (place === undefined) return undefined;
	return linkAt(currentDocument(), place) === undefined ? undefined : place;
}

/** Whether a click follows the link it is on: one with Ctrl held, or Command on macOS. */
function followsLinks(event: MouseEvent): boolean {
	return event.button === 0 && !event.shiftKey && (event.ctrlKey || event.metaKey);
}

/** Whether a point is left of the page's text, where a click selects a line. */
function isInMargin(point: PagePoint, place: PressPlace): boolean {
	const margin = currentLayout().pages[point.page]?.margins.left ?? 0;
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

/** Whether the right button leaves the selection as it is, for the menu to act on: selected cells, and text that it is pressed on. */
function keepsSelection(event: MouseEvent, place: PressPlace | undefined): boolean {
	const selected = selection();
	if (event.button !== 2 || selected.kind === "objects") return false;
	return selected.kind === "cells" || holdsPlace(selected, place);
}

/** What the pointer does on the pages inside `surface`. */
class PointerSelection {
	private readonly surface: HTMLElement;
	private readonly session: HeadlessSession;
	private readonly followLink: () => void;
	/** Ends the dragging that is under way. */
	private dragging = new AbortController();

	constructor(surface: HTMLElement, session: HeadlessSession, followLink: () => void) {
		this.surface = surface;
		this.session = session;
		this.followLink = followLink;
	}

	press(event: MouseEvent): void {
		this.dragging.abort();
		const point = pointUnder(this.surface, event);
		if (point === undefined) return;
		const object = objectUnder(event, point.page);
		const place = placeAt(point, object);
		if (keepsSelection(event, place)) return;
		const edge = object === undefined ? tableEdgeAt(currentLayout(), point) : undefined;
		if (edge !== undefined) {
			this.pressEdge(event, edge, point);
			return;
		}
		if (place !== undefined && this.pressLink(event, point, place)) return;
		if (place !== undefined) {
			this.clickText(event, place, object === undefined && isInMargin(point, place));
			if (event.button === 0 && event.detail === 1) this.startDragging(object);
		} else if (object !== undefined) this.clickObject(event, object);
	}

	stop(): void {
		this.dragging.abort();
	}

	/** Puts the cursor in the link under the pointer and follows it, or leaves that to the menu of the right button. Tells whether it did either. */
	private pressLink(event: MouseEvent, point: PagePoint, nearest: PressPlace): boolean {
		if (event.button !== 2 && !followsLinks(event)) return false;
		const place = placeInLink(point, nearest);
		if (place === undefined) return false;
		void this.session.run("text.place", { ...place });
		if (event.button === 0) this.followLink();
		return true;
	}

	private clickText(event: MouseEvent, place: PressPlace, isBesideLine: boolean): void {
		const unit = unitOf(event, isBesideLine);
		const from = event.shiftKey ? selectionStart() : undefined;
		if (from !== undefined) selectTo(this.session, from, place);
		else if (unit === undefined) void this.session.run("text.place", { ...place });
		else void this.session.run("select.unit", { ...place, unit });
	}

	private clickObject(event: MouseEvent, object: PlacedObject): void {
		const follows = object.drawing.link !== null && followsLinks(event);
		const adds = !follows && (event.shiftKey || event.ctrlKey || event.metaKey);
		const mode = adds ? "toggle" : "single";
		void this.session.run("object.select", { objects: [object.drawing.name], mode });
		if (follows) this.followLink();
	}

	/** Selects the row or column beside the pointer, and as many as it is dragged along. */
	private pressEdge(event: MouseEvent, { unit, cell }: TableEdge, pressed: PagePoint): void {
		const { table, row, column } = cell;
		const selectAlong = (point: PagePoint) => {
			const to = nearestCell(currentLayout(), table, point) ?? cell;
			const corners = { row, column, toRow: to.row, toColumn: to.column };
			void this.session.run("table.select", { what: unit, table: table.number, ...corners });
		};
		selectAlong(pressed);
		if (event.button === 0) this.follow(selectAlong);
	}

	/** Selects as far as the pointer goes, inside one object or in the body. */
	private startDragging(within: PlacedObject | undefined): void {
		const from = selectionStart();
		this.follow((point) => {
			const to = placeAt(point, within);
			if (from !== undefined && to !== undefined) selectTo(this.session, from, to);
		});
	}

	/** Tells each point that the pointer goes to until its button is let go. */
	private follow(select: (point: PagePoint) => void): void {
		this.dragging = new AbortController();
		const { signal } = this.dragging;
		const onMove = (event: MouseEvent) => {
			const point = pointUnder(this.surface, event);
			if (point !== undefined) select(point);
		};
		document.addEventListener("mousemove", onMove, { signal });
		document.addEventListener("mouseup", () => this.stop(), { signal });
	}
}

/** Puts the cursor where the pages, its children, are clicked, and selects text and objects with the pointer. */
export function PointerSurface(props: {
	session: HeadlessSession;
	/** Follows the link at the cursor or on the selected object. */
	onFollowLink: () => void;
	children: JSX.Element;
}) {
	let surface: HTMLDivElement | undefined;
	let pointer: PointerSelection | undefined;
	onMount(() => {
		if (surface === undefined) return;
		pointer = new PointerSelection(surface, props.session, () => props.onFollowLink());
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
