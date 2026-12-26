import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, numberWithin, requiredChoice } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	acceptDialog,
	type CommandState,
	commandActions,
	runCommand,
} from "../../model/command-actions.ts";
import { currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { isDroppable, MOST_DISTANCE, MOST_DROPPED } from "../../model/drop-cap.ts";
import { fontName } from "../../model/font-name.ts";
import { loadWantedFonts } from "../../model/fonts.ts";
import { applyParagraphs } from "../../model/format-paragraphs.ts";
import { type DropCapSettings, withDropCap, withoutDropCap } from "../../model/make-drop-cap.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { paragraphAt } from "../../model/places.ts";
import { cursorPlace, rangeOf } from "../../model/selection.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { firstLetters } from "./logic/first-letters.ts";

const INSERT = "insert.drop-cap";
const FORMAT = "format.drop-cap";

const INSERTED = ["none", "dropped", "in-margin"] as const;

/** The positions that the dialog offers, each with that of the drop cap it makes. */
const DIALOG_POSITIONS = {
	None: undefined,
	Dropped: "dropped",
	"In margin": "in-margin",
} as const;

type DialogPosition = keyof typeof DIALOG_POSITIONS;

export const POSITIONS: readonly DialogPosition[] = ["None", "Dropped", "In margin"];

/** How many lines high a drop cap is unless the dialog says otherwise. */
const USUAL_LINES = 3;
export const LINES_RANGE = [1, MOST_DROPPED] as const;
export const DISTANCE_RANGE = [0, MOST_DISTANCE] as const;

/** What the Drop Cap dialog sets. */
export interface ShownDropCap {
	readonly position: DialogPosition;
	/** The name of a font, or +Heading or +Body for one of the theme's. */
	readonly font: string;
	readonly lines: number;
	/** The space between the letters and the text, in points. */
	readonly distance: number;
}

// What the commands act on

/** A paragraph and the offset that its drop cap goes up to. */
interface Target {
	readonly document: OpenDocument;
	readonly block: ParagraphBlock;
	readonly end: number;
}

/** The letters selected from the start of the cursor's paragraph on, or "" for none. */
function selectedLetters(text: string): string {
	const selected = selection();
	if (selected.kind !== "text") return "";
	const { paragraph, start, to, end } = rangeOf(selected);
	const letters = paragraph === to && start === 0 ? text.slice(0, end) : "";
	return letters.trim() !== "" && isDroppable(letters) ? letters : "";
}

/** The cursor's paragraph with the letters that a drop cap takes there, or undefined where none can be. */
function findTarget(): Target | undefined {
	const place = cursorPlace(selection());
	if (isReadOnly() || place === undefined || place.in !== null) return undefined;
	const document = currentDocument();
	const block = paragraphAt(document, place);
	const { inline, dropCap } = document.looks.paragraph(block);
	const letters = selectedLetters(inline.text) || dropCap?.text || firstLetters(inline.text);
	return letters === "" ? undefined : { document, block, end: letters.length };
}

function hasNoLetters(): boolean {
	return findTarget() === undefined;
}

/** The target's paragraph with a drop cap, or without one where no settings are given. */
function changed(
	{ document, block, end }: Target,
	settings: DropCapSettings | undefined,
): XmlElement {
	return settings === undefined
		? withoutDropCap(block, document.looks.paragraph(block))
		: withDropCap(document, block, end, settings);
}

function changeDropCap(settings: DropCapSettings | undefined): void {
	const target = findTarget();
	if (target === undefined) return;
	const { document, block } = target;
	const hasNone = document.looks.paragraph(block).dropCap === undefined;
	if (settings === undefined && hasNone) return;
	const paragraph = changed(target, settings);
	applyParagraphs(t("drop-cap.title"), document.pack, new Map([[block, () => paragraph]]), () =>
		changeDropCap(settings),
	);
}

/** Changes the drop cap once the fonts that its size is worked out from are loaded. */
async function dropLetters(settings: DropCapSettings | undefined): Promise<void> {
	const target = findTarget();
	if (target === undefined) return;
	// Making it once asks for its fonts.
	changed(target, settings);
	await loadWantedFonts();
	changeDropCap(settings);
}

// The commands

const insert: Command = {
	async run(args) {
		const position = requiredChoice(args, "position", INSERTED);
		const usual = { font: undefined, lines: USUAL_LINES, distance: 0 };
		await dropLetters(position === "none" ? undefined : { ...usual, position });
	},
	disabled: hasNoLetters,
};

/** What the dialog opens with: the drop cap of the cursor's paragraph, or None. */
export function openedDropCap(): ShownDropCap {
	const usual = { position: "None", font: "+Body", lines: USUAL_LINES, distance: 0 } as const;
	const target = findTarget();
	if (target === undefined) return usual;
	const { dropCap, pieces } = target.document.looks.paragraph(target.block);
	const look = pieces.find(({ inDropCap }) => inDropCap)?.look;
	if (dropCap === undefined || look === undefined) return usual;
	const { lines, distance } = dropCap;
	return {
		position: dropCap.position === "dropped" ? "Dropped" : "In margin",
		font: look.themeFont ?? look.font,
		...{ lines, distance },
	};
}

/** The number of lines that arguments give, or undefined where they leave it out. */
function linesArgument({ lines }: Arguments): number | undefined {
	const [least, most] = LINES_RANGE;
	const message = t("problem.field-between", { field: t("drop-cap.lines"), least, most });
	const given = numberWithin(lines, LINES_RANGE, message);
	if (given !== undefined && !Number.isInteger(given)) throw new Error(message);
	return given;
}

function distanceArgument({ distance }: Arguments): number | undefined {
	const [least, most] = DISTANCE_RANGE;
	const message = t("problem.field-points", { field: t("drop-cap.distance"), least, most });
	return numberWithin(distance, DISTANCE_RANGE, message);
}

/** The settings that arguments give, those the dialog opens with where they leave one out. */
function dropCapSettings(args: Arguments): ShownDropCap {
	const opened = openedDropCap();
	return {
		position: choice(args, "position", { choices: POSITIONS, usual: opened.position }),
		font: fontName(args) ?? opened.font,
		lines: linesArgument(args) ?? opened.lines,
		distance: distanceArgument(args) ?? opened.distance,
	};
}

const format: Command = {
	async run(args) {
		const { position: named, ...settings } = dropCapSettings(args);
		const position = DIALOG_POSITIONS[named];
		await dropLetters(position && { ...settings, position });
	},
	disabled: hasNoLetters,
	dialog: (typed) => ({ ...dropCapSettings(typed) }),
};

export const commands: Commands = { [INSERT]: insert, [FORMAT]: format };

// The interface

/** Whether the Drop Cap dialog is open. */
const [isDropping, setIsDropping] = createSignal(false);

export { isDropping };

export function closeDropCap(): void {
	setIsDropping(false);
}

/** Drops the letters as the dialog says and closes it. On a problem it stays open and shows that. */
export function acceptDropCap(session: HeadlessSession, settings: ShownDropCap): Promise<void> {
	return acceptDialog(session, FORMAT, { ...settings }, closeDropCap);
}

/** Whether the cursor or the selection is in a drop cap. */
function isInDropCap(): boolean {
	const selected = selection();
	const target = selected.kind === "text" ? findTarget() : undefined;
	if (selected.kind !== "text" || target === undefined) return false;
	const { dropCap } = target.document.looks.paragraph(target.block);
	const { paragraph, start, to, end } = rangeOf(selected);
	return dropCap !== undefined && paragraph === to && start < dropCap.end && end <= dropCap.end;
}

/** The Drop Cap submenu of the Insert menu, and what a right-click on a drop cap offers. */
export function dropCapActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const disabled = state.disabled.includes(FORMAT);
	const current = DIALOG_POSITIONS[openedDropCap().position] ?? "none";
	const items = INSERTED.map(
		(position): MenuAction => ({
			...{ label: t(`drop-cap.${position}`), disabled },
			...{ isChoice: true, checked: position === current },
			run: () => void runCommand(session, INSERT, { position }),
		}),
	);
	const open = () => setIsDropping(true);
	const options: MenuAction = { label: t("drop-cap.options"), disabled, run: open };
	const dialog: MenuAction = { label: t("drop-cap.title"), disabled, run: open };
	return {
		menu: { ...plain(INSERT, t("drop-cap.title")), submenu: [...items, options] },
		context: () => (isInDropCap() ? [dialog] : []),
	};
}
