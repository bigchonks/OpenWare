import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { choice, numberWithin, optionalFlag, optionalText } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { threadOfText } from "../../model/commented-text.ts";
import { objectNamed } from "../../model/delete-objects.ts";
import { applyEdit, currentDocument, isReadOnly, select, selection } from "../../model/document.ts";
import { insertTextBox } from "../../model/insert-text-box.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { withInside } from "../../model/new-object.ts";
import { notePlace } from "../../model/note-place.ts";
import { rangeToFill } from "../../model/placed-pictures.ts";
import { objectAround, storyAt, wholeRange } from "../../model/places.ts";
import { cursorAt, cursorPlace } from "../../model/selection.ts";
import { galleryName } from "../../model/shape-gallery.ts";
import {
	goesOnFromAnother,
	type TextShape,
	textAdded,
	textBodiesChanged,
} from "../../model/shape-text.ts";
import { setSidePane, sidePane } from "../../model/side-pane.ts";
import { MOST_POINTS } from "../../model/size-objects.ts";
import { currentLayout } from "../../model/state.ts";
import {
	type MarginSide,
	TEXT_ANCHORS,
	TEXT_DIRECTIONS,
	type TextAnchor,
	type TextBodyChange,
	type TextDirection,
} from "../../model/text-body.ts";
import {
	TEXT_BOX_DESIGNS,
	type TextBoxDesign,
	textBoxDesign,
} from "../../model/text-box-designs.ts";
import { columnIn } from "../../model/text-column.ts";
import { showView, view } from "../../model/view.ts";
import { t } from "../../text.ts";

const INSERT = "insert.text-box";
const EDIT = "shape.edit-text";
export const DIRECTION = "shape.text-direction";
export const ALIGN = "shape.align-text";
export const BODY = "shape.text-box";

/** The kinds of object that hold text. */
const HOLDERS: ReadonlySet<string> = new Set(["shape", "text-box"]);

// Inserting a ready-made text box

/** Whether no text box can go where the selection is: while the document is only looked at, and in another text box, a note and a comment. */
function takesNoTextBox(): boolean {
	const where = cursorPlace(selection())?.in ?? null;
	const isApart = objectAround(where) !== undefined || notePlace(where) !== undefined;
	return isReadOnly() || isApart || threadOfText(currentDocument(), where) !== undefined;
}

/** Inserts a text box at the cursor, or where the selected objects are, and returns its name. */
function insertDesign(design: TextBoxDesign): string | undefined {
	const document = currentDocument();
	const range = rangeToFill(document, selection());
	const layout = currentLayout();
	const page = layout.pages[columnIn(layout).page];
	if (range === undefined || page === undefined) return undefined;
	const place = { in: range.in, paragraph: range.paragraph, offset: 0 };
	const { name, ...change } = insertTextBox(document, design, { place, page });
	// Draft shows nothing that floats.
	if (view() === "draft") showView("print-layout");
	applyEdit({
		...change,
		name: t("text-boxes.menu"),
		repeat: () => {
			if (!takesNoTextBox()) insertDesign(design);
		},
	});
	return name;
}

function insert(args: Arguments): string | undefined {
	const name = optionalText(args, "design");
	if (name === undefined) throw new Error(t("problem.text", { name: "design" }));
	return insertDesign(textBoxDesign(name));
}

// Which shapes the commands are for

/** The shapes and text boxes that an object with a name is or holds. */
function shapesNamed(name: string): TextShape[] {
	const found = objectNamed(currentDocument(), name);
	if (found === undefined) return [];
	const { anchored, drawing } = found;
	return withInside(drawing)
		.filter(({ kind }) => HOLDERS.has(kind))
		.map((each) => ({ anchored, drawing: each }));
}

/** The selected shapes and text boxes, those in selected groups too, or the one whose text is edited. */
function chosenShapes(): TextShape[] {
	const selected = selection();
	if (selected.kind === "objects") return [...new Set(selected.names)].flatMap(shapesNamed);
	const around = objectAround(cursorPlace(selected)?.in ?? null);
	return around === undefined ? [] : shapesNamed(around);
}

function takesNoBody(): boolean {
	return isReadOnly() || chosenShapes().length === 0;
}

/** Whether text cannot be turned: none of the shapes holds any. */
function takesNoDirection(): boolean {
	return isReadOnly() || chosenShapes().every(({ drawing }) => drawing.text === undefined);
}

// Typing in a shape

/** The one shape that is selected and can hold text, or undefined where none or more are. */
function selectedShape(): TextShape | undefined {
	const selected = selection();
	if (selected.kind !== "objects" || selected.names.length !== 1) return undefined;
	const [name] = selected.names;
	const shape = shapesNamed(name ?? "").find(({ drawing }) => drawing.name === name);
	return shape === undefined || goesOnFromAnother(shape) ? undefined : shape;
}

/** Puts the cursor at the end of the text of the selected shape, which gets an empty paragraph where it has none. */
function editText(): void {
	const shape = selectedShape();
	if (shape === undefined) return;
	const document = currentDocument();
	const where = { object: shape.drawing.name };
	if (shape.drawing.text !== undefined) {
		const { to, end } = wholeRange(storyAt(document, where));
		select(cursorAt({ in: where, paragraph: to, offset: end }));
		return;
	}
	applyEdit({
		name: t("text-boxes.add-text"),
		pack: textAdded(document, shape),
		selection: cursorAt({ in: where, paragraph: 1, offset: 0 }),
		repeat: () => {
			if (!takesNoText()) editText();
		},
	});
}

function takesNoText(): boolean {
	return isReadOnly() || selectedShape() === undefined;
}

// How text sits in the shapes

/** Changes how text sits in the chosen shapes, as one step of Undo. */
function changeBodies(name: string, change: TextBodyChange): void {
	applyEdit({
		name,
		pack: textBodiesChanged(currentDocument(), chosenShapes(), change),
		selection: selection(),
		repeat: () => {
			if (!takesNoBody()) changeBodies(name, change);
		},
	});
}

function givenDirection(args: Arguments, usual: TextDirection): TextDirection {
	return choice(args, "direction", { choices: TEXT_DIRECTIONS, usual });
}

function givenAnchor(args: Arguments, usual: TextAnchor): TextAnchor {
	return choice(args, "alignment", { choices: TEXT_ANCHORS, usual });
}

/** What the arguments of the Text Box section ask for, undefined for what stays. */
function givenBody(args: Arguments) {
	const message = t("problem.text-margin", { most: MOST_POINTS });
	const margin = (side: MarginSide) => numberWithin(args[side], [0, MOST_POINTS], message);
	return {
		insets: {
			left: margin("left"),
			right: margin("right"),
			top: margin("top"),
			bottom: margin("bottom"),
		},
		fits: optionalFlag(args, "resizeToFit"),
		wraps: optionalFlag(args, "wrapText"),
		staysUpright: optionalFlag(args, "noRotate"),
	};
}

function setBody(args: Arguments): void {
	const { insets, ...flags } = givenBody(args);
	const isAsked = [...Object.values(insets), ...Object.values(flags)].some(
		(each) => each !== undefined,
	);
	if (isAsked) changeBodies(t("text-boxes.menu"), { insets, ...flags });
}

/** How text sits in the first of the chosen shapes. */
function shownBody() {
	const [shape] = chosenShapes();
	if (shape === undefined) throw new Error(t("problem.no-object-selected"));
	return shape.drawing.textBody;
}

/** What the Text Box section shows, by the names the commands take, or undefined while no shape is chosen. */
export function sectionSettings() {
	if (chosenShapes().length === 0) return undefined;
	return { ...directionSettings({}), ...anchorSettings({}), ...bodySettings({}) };
}

function directionSettings(typed: Arguments) {
	return { direction: givenDirection(typed, shownBody().direction) };
}

function anchorSettings(typed: Arguments) {
	return { alignment: givenAnchor(typed, shownBody().anchor) };
}

function bodySettings(typed: Arguments) {
	const { insets, fits, wraps, staysUpright } = shownBody();
	const given = givenBody(typed);
	return {
		left: given.insets.left ?? insets.left,
		right: given.insets.right ?? insets.right,
		top: given.insets.top ?? insets.top,
		bottom: given.insets.bottom ?? insets.bottom,
		resizeToFit: given.fits ?? fits,
		wrapText: given.wraps ?? wraps,
		noRotate: given.staysUpright ?? staysUpright,
	};
}

const direction: Command = {
	run: (args) =>
		changeBodies(t("text-boxes.direction"), { direction: givenDirection(args, "horizontal") }),
	disabled: takesNoDirection,
	dialog: directionSettings,
};

const align: Command = {
	run: (args) => changeBodies(t("text-boxes.align"), { anchor: givenAnchor(args, "middle") }),
	disabled: takesNoBody,
	dialog: anchorSettings,
};

export const commands: Commands = {
	[INSERT]: { run: insert, disabled: takesNoTextBox },
	[EDIT]: { run: editText, disabled: takesNoText },
	[DIRECTION]: direction,
	[ALIGN]: align,
	[BODY]: { run: setBody, disabled: takesNoBody, dialog: bodySettings },
};

// The menus and the pane

/** Whether the Format Shape pane is open. */
export function isShapePaneOpen(): boolean {
	return sidePane() === "format-shape";
}

export function closeShapePane(): void {
	if (isShapePaneOpen()) setSidePane(null);
}

export const DIRECTION_NAMES: Readonly<Record<TextDirection, () => string>> = {
	horizontal: () => t("text-boxes.horizontal"),
	"rotate-90": () => t("text-boxes.rotate-90"),
	"rotate-270": () => t("text-boxes.rotate-270"),
};

export const ANCHOR_NAMES: Readonly<Record<TextAnchor, () => string>> = {
	top: () => t("text-boxes.top"),
	middle: () => t("text-boxes.middle"),
	bottom: () => t("text-boxes.bottom"),
};

/** The item of one of several choices. */
function choiceItem(label: string, checked: boolean, choose: () => Promise<void>): MenuAction {
	return { label, isChoice: true, checked, run: () => void choose() };
}

/** The Text Box submenu of the Insert menu, the submenus of the Shape menu, and what a right-click on a shape offers. */
export function textBoxActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const [first] = chosenShapes();
	const body = first?.drawing.textBody;
	const designs = TEXT_BOX_DESIGNS.map(([design, { name }]): MenuAction => {
		return { label: name(), run: () => void runCommand(session, INSERT, { design }) };
	});
	const draw: MenuAction = {
		label: t("text-boxes.draw"),
		run: () => void runCommand(session, "shape.choose", { shape: galleryName("text-box") }),
	};
	const directions = TEXT_DIRECTIONS.map((each) =>
		choiceItem(DIRECTION_NAMES[each](), body?.direction === each, () =>
			runCommand(session, DIRECTION, { direction: each }),
		),
	);
	const options: MenuAction = {
		label: t("text-boxes.direction-options"),
		run: () => void setSidePane("format-shape"),
	};
	const anchors = TEXT_ANCHORS.map((each) =>
		choiceItem(ANCHOR_NAMES[each](), body?.anchor === each, () =>
			runCommand(session, ALIGN, { alignment: each }),
		),
	);
	const editing = first?.drawing.text === undefined ? "add-text" : "edit-text";
	return {
		insert: { ...plain(INSERT, t("text-boxes.menu")), submenu: [...designs, draw] },
		direction: {
			...plain(DIRECTION, t("text-boxes.direction")),
			submenu: [...directions, options],
		},
		align: { ...plain(ALIGN, t("text-boxes.align")), submenu: anchors },
		context: () => (selectedShape() === undefined ? [] : [plain(EDIT, t(`text-boxes.${editing}`))]),
	};
}
