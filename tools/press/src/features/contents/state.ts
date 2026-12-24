import type {
	HeadlessSession,
	PressIn,
	PressObjectKind,
	PressPlace,
} from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { applyStyle, availableStyles } from "../../model/apply-style.ts";
import { choice, wholeNumber } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { type ContentsTable, contentsAt, contentsTables } from "../../model/contents.ts";
import { applyEdit, currentDocument, mode, selection } from "../../model/document.ts";
import {
	CONTENTS_DESIGNS,
	type ContentsDesign,
	insertContents,
	removeContents,
	updateContents,
} from "../../model/edit-contents.ts";
import { findNamed } from "../../model/find-named.ts";
import { hasNoParagraph, selectedParagraphs } from "../../model/format-paragraphs.ts";
import { selectedObjects } from "../../model/links.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { isCell, isInBody } from "../../model/places.ts";
import { cursorPlace } from "../../model/selection.ts";
import { currentLayout } from "../../model/state.ts";
import { t } from "../../text.ts";

const INSERT = "reference.contents";
const ADD_TEXT = "reference.add-text";
const UPDATE = "reference.update-contents";
const REMOVE = "reference.remove-contents";

/** What Update Table changes, by the names the spec gives them. */
const NUMBERS = "Update page numbers only";
const ENTIRE = "Update entire table";
const UPDATES = [NUMBERS, ENTIRE] as const;
/** What the dialog opens with. */
export const USUAL_UPDATE = NUMBERS;

export type Update = (typeof UPDATES)[number];

/** The level that takes a paragraph out of the table of contents. */
const NO_LEVEL = "none";
const LEVELS = [1, 2, 3] as const;

/** The objects whose own text the Add Text levels are not for. */
const TEXT_OBJECTS: readonly PressObjectKind[] = ["shape", "text-box", "smartart"];

/** Whether a text is a footnote or endnote, or a cell in one. */
function isInNote(where: PressIn | null): boolean {
	if (isCell(where)) return isInNote(where.in ?? null);
	return where !== null && ("footnote" in where || "endnote" in where);
}

/** Where a table of contents goes: at the cursor, or before the paragraph of the selected object. */
function insertPlace(): PressPlace | undefined {
	const selected = selection();
	const cursor = cursorPlace(selected);
	if (cursor !== undefined) return cursor;
	const [object] = selectedObjects(currentDocument(), selected);
	if (object === undefined) return undefined;
	const { story, number } = object.paragraph;
	return { in: story.where, paragraph: number, offset: 0 };
}

function takesNoTable(): boolean {
	const place = insertPlace();
	return mode() === "Viewing" || place === undefined || isInNote(place.in);
}

function insert(design: ContentsDesign): void {
	const place = insertPlace();
	if (place === undefined || takesNoTable()) return;
	applyEdit({
		...insertContents(currentDocument(), place, design),
		name: t("contents.table"),
		repeat: () => insert(design),
	});
}

/** Whether what is selected is outside the text that a table of contents lists. */
function isOutsideText(): boolean {
	const selected = selection();
	if (hasNoParagraph()) return true;
	const objects = selectedObjects(currentDocument(), selected);
	if (objects.some(({ drawing }) => TEXT_OBJECTS.includes(drawing.kind))) return true;
	return selectedParagraphs().some(({ story }) => !isInBody(story.where));
}

/** The style that a level gives a paragraph. Throws a problem for a level that is none. */
function levelStyle(args: Arguments): string {
	if (args.level === NO_LEVEL) return "Normal";
	const level = wholeNumber(args, "level");
	const known = LEVELS.find((each) => each === level);
	if (known !== undefined) return `Heading ${known}`;
	throw new Error(t("problem.level-between", { least: 1, most: LEVELS.length }));
}

function addText(args: Arguments): void {
	const style = findNamed(availableStyles(currentDocument()), levelStyle(args));
	if (style !== undefined) applyStyle(t("contents.add-text"), style);
}

/** The table that the cursor is in, or undefined for all of them. */
function tableAtCursor(): ContentsTable | undefined {
	return contentsAt(currentDocument(), selection());
}

function update(what: Update): void {
	const document = currentDocument();
	const chosen = tableAtCursor();
	const tables = chosen === undefined ? contentsTables(document) : [chosen];
	if (tables.every(({ field }) => field === undefined)) throw new Error(t("problem.no-contents"));
	const change = updateContents(document, selection(), {
		isWhole: what === ENTIRE,
		isChosen: (table) => tables.includes(table),
	});
	if (change.pack === document.pack) return;
	const repeat = () => {
		if (!isOutsideText() && contentsTables(currentDocument()).length > 0) update(what);
	};
	applyEdit({ ...change, name: t("contents.update"), repeat });
}

function updateArgument(args: Arguments): Update {
	return choice(args, "what", { choices: UPDATES, usual: USUAL_UPDATE });
}

function hasNoTable(): boolean {
	return mode() === "Viewing" || contentsTables(currentDocument()).length === 0;
}

function remove(): void {
	const document = currentDocument();
	const table = tableAtCursor() ?? contentsTables(document)[0];
	if (table === undefined) return;
	applyEdit({
		...removeContents(document, table),
		name: t("contents.remove"),
		repeat: remove,
	});
}

export const commands: Commands = {
	[INSERT]: {
		run: (args) =>
			insert(choice(args, "design", { choices: CONTENTS_DESIGNS, usual: "Automatic Table 1" })),
		disabled: takesNoTable,
	},
	[ADD_TEXT]: { run: addText, disabled: isOutsideText },
	[UPDATE]: {
		run: (args) => update(updateArgument(args)),
		disabled: isOutsideText,
		dialog: (typed) => ({ what: updateArgument(typed) }),
	},
	[REMOVE]: { run: remove, disabled: hasNoTable },
};

/** Whether the Update Table of Contents dialog is open. */
const [updating, setUpdating] = createSignal(false);

export { updating };

export function closeUpdateDialog(): void {
	setUpdating(false);
}

/** The choices of the Update Table of Contents dialog, each with its name. */
export function updateChoices(): (readonly [Update, string])[] {
	return [
		[NUMBERS, t("contents.numbers-only")],
		[ENTIRE, t("contents.entire")],
	];
}

/** Updates the table as the dialog asks. */
export function acceptUpdate(session: HeadlessSession, what: Update): void {
	void runCommand(session, UPDATE, { what });
}

function designLabel(design: ContentsDesign): string {
	switch (design) {
		case "Automatic Table 1":
			return t("contents.automatic-1");
		case "Automatic Table 2":
			return t("contents.automatic-2");
		case "Manual Table":
			return t("contents.manual");
	}
}

/** The level that Add Text shows for the cursor's paragraph, or undefined for one in another heading style. */
function currentLevel(): number | typeof NO_LEVEL | undefined {
	const [paragraph] = selectedParagraphs();
	if (paragraph === undefined) return undefined;
	const { look, style } = currentDocument().looks.paragraph(paragraph);
	if (look.outline === null) return NO_LEVEL;
	return LEVELS.find((level) => style === `Heading ${level}`);
}

/** The designs of tables of contents as items of a menu. */
function designItems(session: HeadlessSession, state: CommandState): MenuAction[] {
	const { plain } = commandActions(session, state);
	return CONTENTS_DESIGNS.map((design) => ({
		...plain(INSERT, designLabel(design)),
		run: () => void runCommand(session, INSERT, { design }),
	}));
}

function addTextMenu(session: HeadlessSession, state: CommandState): MenuAction {
	const { plain } = commandActions(session, state);
	const current = currentLevel();
	const items = [NO_LEVEL, ...LEVELS].map((level) => ({
		...plain(
			ADD_TEXT,
			level === NO_LEVEL ? t("contents.no-level") : t("contents.level", { level }),
		),
		checked: level === current,
		isChoice: true,
		run: () => void runCommand(session, ADD_TEXT, { level }),
	}));
	return {
		label: t("contents.add-text"),
		disabled: state.disabled.includes(ADD_TEXT),
		submenu: items,
	};
}

/** The Table of Contents submenu of the References menu, the buttons above a table that the cursor is in, and the key that updates it, as the session's state has them now. */
export function contentsActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const isInTable = tableAtCursor() !== undefined;
	const designs = designItems(session, state);
	const updateTable: MenuAction = {
		label: t("contents.update"),
		shortcuts: isInTable ? ["F9"] : [],
		disabled: state.disabled.includes(UPDATE),
		run: () => setUpdating(true),
	};
	const menu: MenuAction = {
		label: t("contents.table"),
		disabled: state.disabled.includes(INSERT),
		submenu: [
			...designs,
			addTextMenu(session, state),
			updateTable,
			plain(REMOVE, t("contents.remove")),
		],
	};
	return { menu, designs, updateTable, keys: { updateTable } };
}

/** Where the table of contents that the cursor is in stands on the page it starts on, in points from the page's corner, or undefined on other pages. */
export function contentsArea(page: number) {
	const table = tableAtCursor();
	if (table === undefined) return undefined;
	const { lines } = currentLayout();
	const elements = new Set(table.paragraphs.map(({ element }) => element));
	const placed = [...lines]
		.filter(([{ element }]) => elements.has(element))
		.flatMap(([, own]) => own);
	const [first] = placed;
	const last = placed.findLast((line) => line.page === page);
	if (first === undefined || last === undefined || first.page !== page) return undefined;
	const { left, top, box } = first;
	return { left, top, width: box.columnWidth, height: last.top + last.box.height - top };
}
