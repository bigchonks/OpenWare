import type { HeadlessSession, PressWrapping } from "@openware/tool-sdk/headless";
import { ownAnchor } from "../../model/anchor-on-page.ts";
import { choice, numberWithin, requiredChoice } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { type FloatOffsets, paragraphTop } from "../../model/float-position.ts";
import type { AxisPlace } from "../../model/floating-object.ts";
import { frameBounds } from "../../model/frame-bounds.ts";
import type { Layout, PlacedLine, PlacedObject } from "../../model/layout.ts";
import { openLayoutTab } from "../../model/layout-dialog.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { frameOf, selectedObjects } from "../../model/selected-objects.ts";
import { drawingLayout } from "../../model/shown-layout.ts";
import { MOST_POINTS } from "../../model/size-objects.ts";
import { placeDown, type WrappedObject, wrapObjects } from "../../model/wrap-objects.ts";
import {
	DISTANCES,
	type DistanceSide,
	WRAP_SIDES,
	WRAPPINGS,
	type WrapSides,
} from "../../model/wrap-settings.ts";
import { t } from "../../text.ts";

const WRAP = "arrange.wrap";
const OPTIONS = "arrange.wrap-options";
const MOVE = "arrange.move-with-text";
const FIX = "arrange.fix-position";

export const SIDE_NAMES = Object.keys(WRAP_SIDES) as WrapSides[];

/** What objects that go with their paragraph are measured from. */
const WITH_TEXT: ReadonlySet<string> = new Set(["paragraph", "line"]);

// What is selected

/** The objects on the pages that are selected, or that hold a selected one. */
function chosenObjects(layout: Layout): PlacedObject[] {
	return [...new Set(selectedObjects(layout).map(({ placed }) => placed))];
}

function isFloating({ drawing }: PlacedObject): boolean {
	return drawing.wrapping !== "in-line";
}

function takesNoWrap(): boolean {
	return isReadOnly() || selection().kind !== "objects";
}

function takesNoPlace(): boolean {
	return takesNoWrap() || !chosenObjects(drawingLayout()).some(isFloating);
}

// How text goes round the objects

/** What is asked of the way that text goes round objects, each left out for what stays. */
interface AskedWrap {
	readonly style: PressWrapping | undefined;
	readonly sides: WrapSides | undefined;
	readonly distances: Readonly<Record<DistanceSide, number | undefined>>;
}

function askedWrap(args: Arguments): AskedWrap {
	const message = t("problem.wrap-distance", { most: MOST_POINTS });
	const distance = (side: DistanceSide) => numberWithin(args[side], [0, MOST_POINTS], message);
	return {
		style: choice<PressWrapping, undefined>(args, "style", {
			choices: WRAPPINGS,
			usual: undefined,
		}),
		sides: choice<WrapSides, undefined>(args, "sides", { choices: SIDE_NAMES, usual: undefined }),
		distances: {
			top: distance("top"),
			bottom: distance("bottom"),
			left: distance("left"),
			right: distance("right"),
		},
	};
}

/** The way that text goes round an object once it is as asked. */
function wrapFor(
	{ drawing }: PlacedObject,
	{ style, sides, distances }: AskedWrap,
): Pick<WrappedObject, "wrapping" | "settings"> {
	const { wrapping, wrap } = drawing;
	const own = wrap.distances;
	return {
		wrapping: style ?? wrapping,
		settings: {
			sides: sides ?? wrap.sides,
			distances: {
				top: distances.top ?? own.top,
				bottom: distances.bottom ?? own.bottom,
				left: distances.left ?? own.left,
				right: distances.right ?? own.right,
			},
		},
	};
}

/** The line that an object in line stands on. */
function lineOf(lines: readonly PlacedLine[], { offset }: PlacedObject["anchored"]) {
	return lines.findLast(({ box }) => box.line.start <= offset);
}

/** How far an object in line is from its column and its paragraph, its top counting as that of its line. On a later page than the paragraph's it cannot be measured from that, whose top it then takes. */
function floatingPlace(layout: Layout, { anchored, left }: PlacedObject): FloatOffsets {
	const lines = layout.lines.get(anchored.paragraph) ?? [];
	const [first] = lines;
	const line = lineOf(lines, anchored);
	if (first === undefined || line === undefined) return { across: 0, down: 0 };
	const down = line.page === first.page ? line.top - paragraphTop(first) : 0;
	return { across: left - line.left, down };
}

/** Has text go round the selected objects as asked, as one step of Undo. */
function wrapSelected(asked: AskedWrap): void {
	const layout = drawingLayout();
	const objects = chosenObjects(layout).map((placed) => ({
		anchored: placed.anchored,
		drawing: placed.drawing,
		...wrapFor(placed, asked),
		offsets: floatingPlace(layout, placed),
	}));
	const document = currentDocument();
	const pack = wrapObjects(document, objects);
	if (pack === document.pack) return;
	applyEdit({
		name: t("wrap-text.menu"),
		pack,
		selection: selection(),
		repeat: () => {
			if (!takesNoWrap()) wrapSelected(asked);
		},
	});
}

function wrap(args: Arguments): void {
	wrapSelected(askedWrap({ style: requiredChoice(args, "style", WRAPPINGS) }));
}

function setOptions(args: Arguments): void {
	const asked = askedWrap(args);
	const isAsked = [asked.style, asked.sides, ...Object.values(asked.distances)].some(
		(each) => each !== undefined,
	);
	if (isAsked) wrapSelected(asked);
}

/** What the Text Wrapping tab shows, by the names the command takes. */
export interface WrapTabSettings extends Readonly<Record<DistanceSide, number>> {
	readonly style: PressWrapping;
	readonly sides: WrapSides;
}

/** What the Text Wrapping tab shows for the first selected object once `typed` is set in it. Throws when that is nothing an object can have. */
export function wrapSettings(typed: Arguments): WrapTabSettings {
	const [object] = chosenObjects(drawingLayout());
	if (object === undefined) throw new Error(t("problem.no-object-selected"));
	const { wrapping, settings } = wrapFor(object, askedWrap(typed));
	return { style: wrapping, sides: settings.sides, ...settings.distances };
}

// What the objects' places are measured from

/** Has the selected floating objects stay where they are, with the place down the page that `measure` gives them. */
function placeSelected(name: string, measure: (layout: Layout, placed: PlacedObject) => AxisPlace) {
	const layout = drawingLayout();
	const objects = chosenObjects(layout)
		.filter(isFloating)
		.map((placed) => ({ anchored: placed.anchored, place: measure(layout, placed) }));
	applyEdit({
		name,
		pack: placeDown(currentDocument(), objects),
		selection: selection(),
		repeat: () => {
			if (!takesNoPlace()) placeSelected(name, measure);
		},
	});
}

function moveWithText(): void {
	placeSelected(t("wrap-text.move"), (layout, placed) => {
		const { line } = ownAnchor(layout, placed);
		return {
			from: "paragraph",
			offset: placed.top - (line === undefined ? 0 : paragraphTop(line)),
		};
	});
}

function fixPosition(): void {
	placeSelected(t("wrap-text.fix"), (_, { top }) => ({ from: "page", offset: top }));
}

const options: Command = {
	run: setOptions,
	disabled: takesNoWrap,
	dialog: (typed) => ({ ...wrapSettings(typed) }),
};

export const commands: Commands = {
	[WRAP]: { run: wrap, disabled: takesNoWrap },
	[OPTIONS]: options,
	[MOVE]: { run: moveWithText, disabled: takesNoPlace },
	[FIX]: { run: fixPosition, disabled: takesNoPlace },
};

// The menus

/** The seven styles by their names in the menus or in the dialog. */
export function styleNames(place: "menu" | "dialog") {
	return WRAPPINGS.map((style) => [style, t(`wrap-text.${place}-${style}`)] as const);
}

/** The items for text wrapping of the Arrange menu, a right-click on an object and the button beside a selected one. */
export function wrapActions(session: HeadlessSession, state: CommandState) {
	const [first] = takesNoWrap() ? [] : chosenObjects(drawingLayout());
	const { plain } = commandActions(session, state);
	const disabled = state.disabled.includes(WRAP);
	const isChoice = true;
	const styles = styleNames("menu").map(
		([style, label]): MenuAction => ({
			...{ label, disabled, isChoice, checked: first?.drawing.wrapping === style },
			run: () => void runCommand(session, WRAP, { style }),
		}),
	);
	const floats = first !== undefined && isFloating(first);
	const isMoving = floats && WITH_TEXT.has(first.drawing.vertical.from);
	const places: MenuAction[] = [
		{ ...plain(MOVE, t("wrap-text.move")), isChoice, checked: isMoving },
		{ ...plain(FIX, t("wrap-text.fix")), isChoice, checked: floats && !isMoving },
	];
	const open = (label: string): MenuAction => ({
		label,
		disabled,
		run: () => openLayoutTab("wrapping"),
	});
	const menu: MenuAction = {
		label: t("wrap-text.menu"),
		disabled,
		submenu: [
			...styles,
			{ label: t("wrap-text.edit-points"), disabled: true },
			...places,
			open(t("wrap-text.more")),
		],
	};
	return {
		menu,
		beside: [...styles, ...places, open(t("wrap-text.see-more"))],
		context: () => (selection().kind === "objects" ? [menu] : []),
	};
}

/** Where the Layout Options button of a page, by its place from 0, stands: at the top-right corner of the first selected object, or undefined where that is on another page. */
export function besideObject(number: number): { left: number; top: number } | undefined {
	if (takesNoWrap()) return undefined;
	const [object] = selectedObjects(drawingLayout());
	if (object === undefined || object.placed.page !== number) return undefined;
	const { left, top, width } = frameBounds(frameOf(object));
	return { left: left + width, top };
}

/** Which settings a style of wrapping uses. */
export function usedBy(style: PressWrapping): { sides: boolean; across: boolean; down: boolean } {
	const hasSides = style === "square" || style === "tight" || style === "through";
	const down = style === "square" || style === "top-and-bottom";
	return { sides: hasSides, across: hasSides, down };
}

export const DISTANCE_SIDES = Object.keys(DISTANCES) as DistanceSide[];
