import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { withAlternativeText, withDecorative } from "../../model/alternative-text.ts";
import { optionalFlag, requiredText } from "../../model/arguments.ts";
import { changeNames } from "../../model/change-names.ts";
import type { ParagraphChange } from "../../model/change-paragraphs.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import type { Drawing } from "../../model/drawing.ts";
import { cleanText } from "../../model/edit-inline.ts";
import { type FoundObject, selectedObjects } from "../../model/links.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OfficePackage } from "../../model/package.ts";
import type { Selection } from "../../model/selection.ts";
import { setSidePane, sidePane } from "../../model/side-pane.ts";
import { isReading } from "../../model/view.ts";
import { t } from "../../text.ts";
import { isOneLetterApart } from "./logic/is-one-letter-apart.ts";

const PANE = "review.alt-text-pane";
const DESCRIBE = "object.alt-text";
const DECORATE = "object.decorative";

/** How long after a letter the next one still belongs to the same change, in milliseconds. */
const TYPING_PAUSE = 1000;

// The pane

/** Whether the side panel shows the Alt Text pane. */
export function isAltTextPaneOpen(): boolean {
	return sidePane() === "alt-text";
}

function showPane(on: boolean): void {
	if (on) setSidePane("alt-text");
	else if (isAltTextPaneOpen()) setSidePane(null);
}

const pane: Command = {
	run: (args) => showPane(optionalFlag(args, "on") ?? !isAltTextPaneOpen()),
	// Read Mode has no side panel for the pane.
	disabled: isReading,
};

/** Closes the pane. */
export function closeAltTextPane(session: HeadlessSession): void {
	void runCommand(session, PANE, { on: false });
}

// The selected object

/** The one object that is selected, or undefined where none or several are. */
function onlySelected(): FoundObject | undefined {
	const [object, ...others] = selectedObjects(currentDocument(), selection());
	return others.length === 0 ? object : undefined;
}

/** The object that the pane is for, or undefined where none or several are selected. */
export function describedObject(): Pick<Drawing, "altText" | "isDecorative"> | undefined {
	return onlySelected()?.drawing;
}

/** Whether what is told of the selection cannot change. */
function takesNoMark(): boolean {
	return isReadOnly() || onlySelected()?.drawing.names === undefined;
}

function takesNoText(): boolean {
	return takesNoMark() || describedObject()?.isDecorative === true;
}

/** The document's package with a change to the element that names an object. */
function renamed(object: FoundObject, change: ParagraphChange): OfficePackage {
	return changeNames(currentDocument(), [object], change);
}

// Its description

/** What the last change to a description left, and when. */
let lastTyped:
	| {
			readonly pack: OfficePackage;
			readonly selection: Selection;
			readonly text: string;
			readonly time: number;
	  }
	| undefined;

/** Whether a description goes on with the change before it, with one letter more or less without a pause. */
function goesOn(text: string): boolean {
	if (lastTyped === undefined || lastTyped.selection !== selection()) return false;
	const isNext = lastTyped.pack === currentDocument().pack;
	const isSoon = Date.now() - lastTyped.time < TYPING_PAUSE;
	return isNext && isSoon && isOneLetterApart(lastTyped.text, text);
}

function describe(args: Arguments): void {
	const text = cleanText(requiredText(args, "text")).replace(/[\v\f]/g, "\n");
	const object = onlySelected();
	if (object === undefined || object.drawing.altText === text) return;
	const pack = renamed(object, (names) => withAlternativeText(names, text));
	const selected = selection();
	applyEdit({
		name: t("alt-text.title"),
		pack,
		selection: selected,
		joins: goesOn(text),
		repeat: () => {
			if (!takesNoText()) describe(args);
		},
	});
	lastTyped = { pack, selection: selected, text, time: Date.now() };
}

// Whether it is decorative

function decorate(args: Arguments): void {
	const on = optionalFlag(args, "on");
	const object = onlySelected();
	if (object === undefined) return;
	const { isDecorative } = object.drawing;
	const marks = on ?? !isDecorative;
	if (marks === isDecorative) return;
	applyEdit({
		name: t("alt-text.decorative"),
		pack: renamed(object, (names) => withDecorative(names, marks)),
		selection: selection(),
		repeat: () => {
			if (!takesNoMark()) decorate({ on: marks });
		},
	});
}

export const commands: Commands = {
	[PANE]: pane,
	[DESCRIBE]: { run: describe, disabled: takesNoText },
	[DECORATE]: { run: decorate, disabled: takesNoMark },
};

/** Starts a session without the pane. */
export function startAltText(): void {
	showPane(false);
	lastTyped = undefined;
}

// The controls

/** What the pane's controls show and do, as the session's state has them now. */
export function paneControls(session: HeadlessSession, state: CommandState) {
	return {
		takesNoText: state.disabled.includes(DESCRIBE),
		takesNoMark: state.disabled.includes(DECORATE),
		describe: (text: string) => void runCommand(session, DESCRIBE, { text }),
		decorate: (on: boolean) => void runCommand(session, DECORATE, { on }),
	};
}

/** The item of the Arrange menu that shows the pane, and what a right-click on an object offers. */
export function altTextActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const menu: MenuAction = { ...plain(PANE, t("alt-text.title")), checked: isAltTextPaneOpen() };
	return { menu, context: () => (selection().kind === "objects" ? [menu] : []) };
}
