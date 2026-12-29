import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { ownAnchor } from "../../model/anchor-on-page.ts";
import type { Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { offsetsAt } from "../../model/float-position.ts";
import type { AxisAlign, AxisPlace } from "../../model/floating-object.ts";
import { floatingObjects } from "../../model/floating-selection.ts";
import { frameBounds } from "../../model/frame-bounds.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type AxisMove, placeObjects } from "../../model/place-objects.ts";
import type { SizingPage } from "../../model/relative-size.ts";
import { frameOf, type SelectedObject } from "../../model/selected-objects.ts";
import { currentLayout } from "../../model/state.ts";
import { t } from "../../text.ts";
import { distributed, type Span } from "./logic/distributed.ts";

const LEFT = "arrange.align-left";
const CENTRE = "arrange.align-centre";
const RIGHT = "arrange.align-right";
const TOP = "arrange.align-top";
const MIDDLE = "arrange.align-middle";
const BOTTOM = "arrange.align-bottom";
const ACROSS = "arrange.distribute-horizontally";
const DOWN = "arrange.distribute-vertically";
const TO_PAGE = "arrange.align-to-page";
const TO_MARGIN = "arrange.align-to-margin";
const TO_SELECTED = "arrange.align-selected";

/** The fewest objects that have something between the outermost two. */
const LEAST_BETWEEN = 3;

/** How far apart two places may be and still be the same one, in points. */
const SAME_PLACE = 0.005;

type Axis = "across" | "down";

/** What objects line up with: an area of the page each is on, or the span of them all. */
type Reference = "page" | "margin" | "selected";

/** The share of the room left over that goes before an object lined up so. */
const SHARES: Readonly<Record<AxisAlign, number>> = {
	left: 0,
	top: 0,
	center: 0.5,
	right: 1,
	bottom: 1,
};

/** What the menu's last choice lines objects up with, or undefined until one is made. */
const [chosenReference, setChosenReference] = createSignal<Reference>();

/** Has a new session line objects up as it does at first. */
export function startAlign(): void {
	setChosenReference(undefined);
}

// What is selected

/** The selected objects that line up, where they stand on the pages as they print. */
function aligningObjects(): SelectedObject[] {
	return floatingObjects(currentLayout());
}

function isAlone(): boolean {
	return aligningObjects().length < 2;
}

/** What the commands line objects up with now. One object alone has no others to line up with. */
function reference(): Reference {
	const chosen = chosenReference() ?? "selected";
	return chosen === "selected" && isAlone() ? "margin" : chosen;
}

function takesNoAlign(): boolean {
	return isReadOnly() || aligningObjects().length === 0;
}

function takesNoDistribute(): boolean {
	if (takesNoAlign()) return true;
	return reference() === "selected" && aligningObjects().length < LEAST_BETWEEN;
}

// Places along an axis

/** What an object takes of an axis as it is seen, turned about its middle. */
function spanOf(object: SelectedObject, axis: Axis): Span {
	const { left, top, width, height } = frameBounds(frameOf(object));
	return axis === "across" ? { start: left, length: width } : { start: top, length: height };
}

/** The area of a page, or of the room between its margins, along an axis. */
function areaOf({ width, height, margins }: SizingPage, of: "page" | "margin", axis: Axis): Span {
	const length = axis === "across" ? width : height;
	if (of === "page") return { start: 0, length };
	const [before, after] =
		axis === "across" ? [margins.left, margins.right] : [margins.top, margins.bottom];
	return { start: before, length: length - before - after };
}

/** From the first edge of the objects along an axis to the last one. */
function spanOfAll(objects: readonly SelectedObject[], axis: Axis): Span {
	const spans = objects.map((object) => spanOf(object, axis));
	const start = Math.min(...spans.map((span) => span.start));
	const end = Math.max(...spans.map((span) => span.start + span.length));
	return { start, length: end - start };
}

/** The place that has what is seen of an object start at a point of an axis, measured from what it is measured from now. */
function placeStarting(object: SelectedObject, axis: Axis, start: number): AxisPlace {
	const { drawing, placed, page, left, top } = object;
	const by = start - spanOf(object, axis).start;
	const { line } = ownAnchor(currentLayout(), placed);
	const offsets = offsetsAt(drawing, { left: left + by, top: top + by }, { page, line });
	const { from } = axis === "across" ? drawing.horizontal : drawing.vertical;
	return { from, offset: offsets[axis] };
}

/** Whether a file lines up what is seen of an object: it measures the frame before that is turned. */
function isSeenAsFramed(object: SelectedObject, axis: Axis, align: AxisAlign): boolean {
	const framed = axis === "across" ? object.drawing.width : object.drawing.height;
	return align === "center" || Math.abs(spanOf(object, axis).length - framed) < SAME_PLACE;
}

/** The place that lines an object up with an area of its page, or with the objects that are selected. */
function alignedPlace(object: SelectedObject, axis: Axis, align: AxisAlign): AxisPlace {
	const to = reference();
	if (to !== "selected" && isSeenAsFramed(object, axis, align)) return { from: to, offset: align };
	const area =
		to === "selected" ? spanOfAll(aligningObjects(), axis) : areaOf(object.page, to, axis);
	const room = area.length - spanOf(object, axis).length;
	return placeStarting(object, axis, area.start + room * SHARES[align]);
}

/** The places that space objects evenly along an axis, in an area or, without one, between the outermost two. */
function spacedPlaces(
	objects: readonly SelectedObject[],
	axis: Axis,
	area: Span | undefined,
): (readonly [SelectedObject, AxisPlace])[] {
	const spans = objects.map((object) => spanOf(object, axis));
	const starts = [...distributed(spans, area)];
	return starts.flatMap(([span, start]) => {
		const object = objects[spans.indexOf(span)];
		return object === undefined ? [] : [[object, placeStarting(object, axis, start)] as const];
	});
}

/** The places that Distribute gives the selected objects: those of each page in an area of that, or all between the outermost two. */
function distributedPlaces(axis: Axis): Map<SelectedObject, AxisPlace> {
	const to = reference();
	const objects = aligningObjects();
	if (to === "selected") return new Map(spacedPlaces(objects, axis, undefined));
	const byPage = Map.groupBy(objects, ({ placed }) => placed.page);
	const places = [...byPage.values()].flatMap((group) => {
		const page = group[0]?.page;
		return spacedPlaces(group, axis, page && areaOf(page, to, axis));
	});
	return new Map(places);
}

/** Whether a place is the one that an object has already. */
function isOwnPlace({ drawing }: SelectedObject, axis: Axis, { from, offset }: AxisPlace): boolean {
	const own = axis === "across" ? drawing.horizontal : drawing.vertical;
	if (own.from !== from) return false;
	if (typeof offset === "string") return own.align === offset;
	return own.align === undefined && Math.abs(own.offset - offset) < SAME_PLACE;
}

// The commands

/** Puts the selected objects at other places along an axis, as one step of Undo unless all are there already. */
function placeAlong(
	name: string,
	axis: Axis,
	placesFor: () => ReadonlyMap<SelectedObject, AxisPlace>,
	isDisabled: () => boolean,
): void {
	const moves = [...placesFor()]
		.filter(([object, place]) => !isOwnPlace(object, axis, place))
		.map(([{ placed }, place]): AxisMove => ({ anchored: placed.anchored, [axis]: place }));
	if (moves.length === 0) return;
	applyEdit({
		name,
		pack: placeObjects(currentDocument(), moves),
		selection: selection(),
		repeat: () => {
			if (!isDisabled()) placeAlong(name, axis, placesFor, isDisabled);
		},
	});
}

function aligning(name: () => string, axis: Axis, align: AxisAlign): Command {
	const placesFor = () =>
		new Map(
			aligningObjects().map((object) => [object, alignedPlace(object, axis, align)] as const),
		);
	return {
		run: () => placeAlong(name(), axis, placesFor, takesNoAlign),
		disabled: takesNoAlign,
	};
}

function distributing(name: () => string, axis: Axis): Command {
	return {
		run: () => placeAlong(name(), axis, () => distributedPlaces(axis), takesNoDistribute),
		disabled: takesNoDistribute,
	};
}

function choosing(to: Reference): Command {
	return {
		run: () => {
			setChosenReference(to);
		},
	};
}

export const commands: Commands = {
	[LEFT]: aligning(() => t("arrange.align-left"), "across", "left"),
	[CENTRE]: aligning(() => t("arrange.align-centre"), "across", "center"),
	[RIGHT]: aligning(() => t("arrange.align-right"), "across", "right"),
	[TOP]: aligning(() => t("arrange.align-top"), "down", "top"),
	[MIDDLE]: aligning(() => t("arrange.align-middle"), "down", "center"),
	[BOTTOM]: aligning(() => t("arrange.align-bottom"), "down", "bottom"),
	[ACROSS]: distributing(() => t("arrange.distribute-horizontally"), "across"),
	[DOWN]: distributing(() => t("arrange.distribute-vertically"), "down"),
	[TO_PAGE]: choosing("page"),
	[TO_MARGIN]: choosing("margin"),
	[TO_SELECTED]: { ...choosing("selected"), disabled: isAlone },
};

// The Arrange menu

/** The Align submenu, always enabled as what objects line up with can be chosen at any time. `more` holds the items after its own. */
export function alignMenu(
	session: HeadlessSession,
	state: CommandState,
	more: readonly MenuAction[] = [],
): MenuAction {
	const { plain } = commandActions(session, state);
	const to = reference();
	const choice = (command: string, label: string, own: Reference): MenuAction => ({
		...plain(command, label),
		isChoice: true,
		checked: to === own,
	});
	return {
		label: t("arrange.align"),
		submenu: [
			plain(LEFT, t("arrange.align-left")),
			plain(CENTRE, t("arrange.align-centre")),
			plain(RIGHT, t("arrange.align-right")),
			plain(TOP, t("arrange.align-top")),
			plain(MIDDLE, t("arrange.align-middle")),
			plain(BOTTOM, t("arrange.align-bottom")),
			plain(ACROSS, t("arrange.distribute-horizontally")),
			plain(DOWN, t("arrange.distribute-vertically")),
			choice(TO_PAGE, t("arrange.align-to-page"), "page"),
			choice(TO_MARGIN, t("arrange.align-to-margin"), "margin"),
			choice(TO_SELECTED, t("arrange.align-selected"), "selected"),
			...more,
		],
	};
}
