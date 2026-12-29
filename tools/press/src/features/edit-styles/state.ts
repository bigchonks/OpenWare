import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, untrack } from "solid-js";
import { applyStyle } from "../../model/apply-style.ts";
import {
	choice,
	optionalFlag,
	optionalSettings,
	optionalText,
	requiredText,
} from "../../model/arguments.ts";
import { openBordersTab } from "../../model/borders-dialog.ts";
import { withStyleChanged } from "../../model/change-style.ts";
import { changedFormat } from "../../model/changed-format.ts";
import { layOutWhole } from "../../model/chosen-pages.ts";
import { type Arguments, type Command, type Commands, Question } from "../../model/command.ts";
import { acceptDialog, type CommandState } from "../../model/command-actions.ts";
import { type CursorFormat, cursorFormat } from "../../model/cursor-format.ts";
import { withoutStyle } from "../../model/delete-style.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { openFontTab } from "../../model/font-dialog.ts";
import { hasNoParagraph } from "../../model/format-paragraphs.ts";
import type { FormatPart, FormatTarget } from "../../model/format-target.ts";
import { isInHeadingStyle } from "../../model/given-paragraph.ts";
import {
	changedStyle,
	checkChangeable,
	entryOf,
	type HeldStyle,
	holdStyle,
	inheritedFormat,
	isCharacter,
	type ShownStyle,
	styleSettings,
} from "../../model/held-style.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { withBody } from "../../model/new-document.ts";
import { keepStyleDefault } from "../../model/new-document-defaults.ts";
import { withNewStyle } from "../../model/new-style.ts";
import { type OpenDocument, openDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import { openParagraphTab } from "../../model/paragraph-dialog.ts";
import { pageSettings } from "../../model/pdf-settings.ts";
import { sampleBlocks } from "../../model/sample-blocks.ts";
import { type SketchedSheet, sketchSheet } from "../../model/sketch-sheet.ts";
import {
	type GivenStyle,
	givenChanges,
	givenStyle,
	NEW_DOCUMENTS,
	NO_STYLE,
	type StyleScope,
	styleScope,
	styleType,
} from "../../model/style-arguments.ts";
import { closeStyleDialog, openStyleDialog, styleDialog } from "../../model/style-dialogs.ts";
import type { ShownFormat } from "../../model/style-format.ts";
import { styleLabel } from "../../model/style-list.ts";
import type { StyleEntry } from "../../model/styles.ts";
import { openTabsDialog } from "../../model/tabs-dialog.ts";
import { withStyleUpdated } from "../../model/update-style.ts";
import { element } from "../../model/xml.ts";
import { t } from "../../text.ts";

const CREATE = "style.create";
const MODIFY = "style.modify";
const UPDATE = "style.update";
const RENAME = "style.rename";
const DELETE = "style.delete";
const GALLERY = "style.gallery";

const ANSWERS = ["delete", "cancel"] as const;

/** The settings that the dialogs show of a style. */
type DraftSettings = ShownStyle & { readonly scope: StyleScope };

/** A style as it is while a dialog makes or changes it. */
export interface StyleDraft {
	readonly settings: DraftSettings;
	/** The formatting that it has from the style that it is based on. */
	readonly inherited: ShownFormat;
	/** The document with the style as the dialog has it. */
	readonly document: OpenDocument;
	readonly id: string;
}

/** The draft of a style of a package, with what is typed for it. */
function draftOf(pack: OfficePackage, id: string, name: string | undefined, typed: Arguments) {
	const document = openDocument(pack);
	const settings = styleSettings(document, id);
	return {
		settings: { ...settings, name: name ?? settings.name, scope: styleScope(typed) },
		inherited: inheritedFormat(document, id),
		document,
		id,
	} satisfies StyleDraft;
}

// Making a style

/** A new style from the formatting at the cursor, with what is given in place of some of it. */
function madeStyle(args: Arguments, given: GivenStyle, cursor: CursorFormat): HeldStyle {
	const type = styleType(args);
	const base = type === "Character" ? cursor.textStyle : cursor.style;
	return withNewStyle(currentDocument(), type, given, { base, format: cursor.own });
}

const create: Command = {
	async run(args) {
		const scope = styleScope(args);
		const cursor = cursorFormat();
		const { pack, id } = madeStyle(args, givenStyle(args), cursor);
		const made = openDocument(pack);
		applyStyle(t("edit-styles.create"), entryOf(made, id), { pack, taken: cursor.own.text });
		if (scope === NEW_DOCUMENTS) await keepStyleDefault(made, id);
	},
	disabled: hasNoParagraph,
	dialog: (typed) => ({ ...newDraft(typed).settings }),
};

/** What the dialog for a new style shows once some settings are typed into it. A name is checked only as the style is made. */
export function newDraft(typed: Arguments): StyleDraft {
	const { name, ...given } = givenStyle(typed);
	const { pack, id } = madeStyle(typed, given, cursorFormat());
	return draftOf(pack, id, name, typed);
}

// Changing one

/** The style with a name, which the document has then, to change. Throws a problem for one that nothing changes. */
function heldToChange(name: string): { readonly document: OpenDocument; readonly id: string } {
	const document = currentDocument();
	const style = changedStyle(document, name);
	checkChangeable(style);
	const { pack, id } = holdStyle(document, style);
	return { document: openDocument(pack), id };
}

/** Makes a change to a style one step to undo, whatever is selected then. */
function editStyle(
	name: string,
	style: string,
	change: (document: OpenDocument, id: string) => OfficePackage,
): OpenDocument {
	const { document, id } = heldToChange(style);
	const pack = change(document, id);
	const repeat = () => void editStyle(name, style, change);
	applyEdit({ name, pack, selection: selection(), repeat });
	return openDocument(pack);
}

/** The name of the style that a command is for, that of the cursor's paragraph where it names none. */
function styleArgument(args: Arguments): string {
	return optionalText(args, "style") ?? cursorFormat().style;
}

const modify: Command = {
	async run(args) {
		const settings = optionalSettings(args, "settings") ?? {};
		const scope = styleScope(settings);
		const given = givenChanges(settings);
		const { id } = heldToChange(requiredText(args, "style"));
		const changed = editStyle(
			t("edit-styles.modify-title"),
			requiredText(args, "style"),
			(document, held) => withStyleChanged(document, held, given),
		);
		if (scope === NEW_DOCUMENTS) await keepStyleDefault(changed, id);
	},
	disabled: isReadOnly,
	dialog(args) {
		const style = styleArgument(args);
		const { settings } = changedDraft(style, optionalSettings(args, "settings") ?? {});
		return { style, settings };
	},
};

/** What the dialog for a style shows once some settings are typed into it. A name is checked only as the style gets it. */
export function changedDraft(style: string, typed: Arguments): StyleDraft {
	const { name, ...given } = givenChanges(typed);
	const { document, id } = heldToChange(style);
	return draftOf(withStyleChanged(document, id, given), id, name, typed);
}

const update: Command = {
	run(args) {
		const { document, id } = heldToChange(styleArgument(args));
		const cursor = cursorFormat();
		const pack = withStyleUpdated(document, id, cursor);
		applyStyle(t("edit-styles.update"), entryOf(openDocument(pack), id), {
			...{ pack, taken: cursor.own.text, isForParagraphs: true },
		});
	},
	disabled: hasNoParagraph,
};

const rename: Command = {
	run(args) {
		const name = requiredText(args, "name");
		editStyle(t("edit-styles.rename-title"), requiredText(args, "style"), (document, id) =>
			withStyleChanged(document, id, { name }),
		);
	},
	disabled: isReadOnly,
};

const gallery: Command = {
	run(args) {
		const on = optionalFlag(args, "on");
		editStyle(t("edit-styles.gallery"), requiredText(args, "style"), (document, id) =>
			withStyleChanged(document, id, { addToGallery: on ?? !entryOf(document, id).isQuick }),
		);
	},
	disabled: isReadOnly,
};

// Deleting one

/** The user's style with a name. Throws a problem for a built-in one. */
function styleToDelete(name: string): StyleEntry {
	const style = changedStyle(currentDocument(), name);
	if (style.isCustom) return style;
	throw new Error(t("problem.style-built-in", { name: style.name }));
}

function deleteStyle(name: string): void {
	applyEdit({
		name: t("edit-styles.delete-title"),
		pack: withoutStyle(currentDocument(), styleToDelete(name)),
		selection: selection(),
		repeat: () => deleteStyle(name),
	});
}

/** The question that Delete Style asks. */
export function deleteQuestion(style: string): string {
	return t("edit-styles.delete-question", { name: style });
}

const remove: Command = {
	run(args) {
		const { name } = styleToDelete(requiredText(args, "style"));
		const answer = choice(args, "answer", { choices: ANSWERS, usual: undefined });
		if (answer === undefined) throw new Question(deleteQuestion(name));
		if (answer === "delete") deleteStyle(name);
	},
	disabled: isReadOnly,
};

export const commands: Commands = {
	[CREATE]: create,
	[MODIFY]: modify,
	[UPDATE]: update,
	[RENAME]: rename,
	[DELETE]: remove,
	[GALLERY]: gallery,
};

// The dialogs

/** What the parts of the form for a style's settings share. */
export interface StyleForm {
	/** The style with what is typed, but for a name typed for it. */
	draft(): StyleDraft;
	/** The name in its box. */
	name(): string;
	setName(name: string): void;
	/** Types settings, by the names that the commands give them. Undefined leaves one as it was. */
	change(changed: Arguments): void;
	/** What the dialogs for formatting set while the form is open. */
	readonly target: FormatTarget;
}

/** What is typed into the dialogs for a style: its settings, and its name where that is changed. */
export interface TypedStyle {
	readonly settings: Arguments;
	readonly name?: string;
}

export const NOTHING_TYPED: TypedStyle = { settings: {} };

/** Whether the dialog that does something to a style is open, and for which style, which it stays while the dialog closes. */
export function createAskedStyle(kind: "modify" | "rename" | "delete") {
	const style = createMemo<string>((before) => {
		const dialog = styleDialog();
		return dialog?.kind === kind ? dialog.style : before;
	}, "");
	return { isOpen: () => styleDialog()?.kind === kind, style };
}

/** The name of a style and the others that it goes by, as the dialog for renaming it opens with them. */
export function namesOf(style: string): string {
	const { name, aliases } = changedStyle(currentDocument(), style);
	return [name, ...aliases].join(",");
}

/** The kinds of formatting that are typed setting by setting. */
const TYPED_PARTS: ReadonlySet<string> = new Set(["font", "paragraph"]);

/** Typed settings with changed ones over them. */
function withChanged(typed: Arguments, changed: Arguments): Arguments {
	const merged = Object.entries(changed).map(([name, value]) => {
		const isMerged = TYPED_PARTS.has(name) && value !== undefined;
		if (!isMerged) return [name, value] as const;
		return [
			name,
			changedFormat(optionalSettings(typed, name) ?? {}, optionalSettings(changed, name) ?? {}),
		] as const;
	});
	return { ...typed, ...Object.fromEntries(merged) };
}

/** Typed settings with those of a dialog for formatting over them. */
function withPart(typed: Arguments, part: FormatPart, given: Arguments): Arguments {
	if (part === "tabs") return { ...typed, tabs: given.stops };
	if (part === "borders") {
		return { ...typed, borders: { ...optionalSettings(typed, "borders"), ...given } };
	}
	return withChanged(typed, { [part]: given });
}

/** The form for a style's settings. While something typed cannot be had, the draft stays as it was. */
export function createStyleForm(
	read: (typed: Arguments) => StyleDraft,
	typed: () => TypedStyle,
	onType: (typed: TypedStyle) => void,
): StyleForm {
	const settings = createMemo(() => typed().settings);
	const draft = createMemo<StyleDraft>(
		(before) => {
			const now = settings();
			try {
				return untrack(() => read(now));
			} catch {
				return before;
			}
		},
		untrack(() => read({})),
	);
	const change = (next: Arguments) => onType({ ...typed(), settings: next });
	return {
		draft,
		name: () => typed().name ?? draft().settings.name,
		setName: (name) => onType({ ...typed(), name }),
		change: (changed) => change(withChanged(settings(), changed)),
		target: {
			shown: () => draft().settings,
			isOfText: () => draft().settings.type === "Character",
			isHeading: () => isInHeadingStyle(entryOf(draft().document, draft().id).name),
			give(part, given) {
				const next = withPart(settings(), part, given);
				read(next);
				change(next);
			},
		},
	};
}

/** The page of the preview, whose lengths are twentieths of a point. */
const SAMPLE_PAGE = element("w:sectPr", {}, [
	element("w:pgSz", { "w:w": 9000, "w:h": 2600 }),
	element("w:pgMar", {
		...{ "w:top": 200, "w:right": 200, "w:bottom": 200, "w:left": 200 },
		...{ "w:header": 0, "w:footer": 0, "w:gutter": 0 },
	}),
]);

/** Draws a style as it is in a dialog, on text between other text. */
export async function styleSheet({ document, id }: StyleDraft): Promise<SketchedSheet> {
	const isOfText = isCharacter(entryOf(document, id));
	const blocks = sampleBlocks(
		{ id, isOfText },
		{
			before: t("edit-styles.sample-before"),
			own: t("edit-styles.sample"),
			after: t("edit-styles.sample-after"),
		},
	);
	const sample = openDocument(withBody(document.pack, blocks, SAMPLE_PAGE));
	return sketchSheet(await layOutWhole(sample), [0], pageSettings({}));
}

/** The items of the Format button, each opening a dialog for the style. A style of text alone has no formatting of paragraphs. */
export function formatItems(isOfText: boolean, openNumbering: () => void): MenuAction[] {
	return [
		{ label: t("font.font"), run: () => openFontTab("font") },
		{ label: t("paragraph.title"), disabled: isOfText, run: () => openParagraphTab("indents") },
		{ label: t("edit-styles.tabs"), disabled: isOfText, run: () => openTabsDialog() },
		{ label: t("edit-styles.border"), run: () => openBordersTab("borders") },
		{ label: t("edit-styles.numbering"), disabled: isOfText, run: openNumbering },
	];
}

/** The item of the Styles menu that makes a style, as the session's state has it now. */
export function createStyleAction(state: CommandState): MenuAction {
	return {
		label: t("edit-styles.create"),
		disabled: state.disabled.includes(CREATE),
		run: () => openStyleDialog({ kind: "create" }),
	};
}

function argumentsTyped({ settings, name }: TypedStyle): Arguments {
	return name === undefined ? settings : { ...settings, name };
}

/** Makes the style that is typed. */
export function acceptNew(session: HeadlessSession, typed: TypedStyle): Promise<void> {
	return acceptDialog(session, CREATE, argumentsTyped(typed), closeStyleDialog);
}

/** Gives a style the settings typed. */
export function acceptChanges(
	session: HeadlessSession,
	style: string,
	typed: TypedStyle,
): Promise<void> {
	const settings = argumentsTyped(typed);
	return acceptDialog(session, MODIFY, { style, settings }, closeStyleDialog);
}

export function acceptName(session: HeadlessSession, style: string, name: string): Promise<void> {
	return acceptDialog(session, RENAME, { style, name }, closeStyleDialog);
}

export function acceptDelete(session: HeadlessSession, style: string): Promise<void> {
	return acceptDialog(session, DELETE, { style, answer: "delete" }, closeStyleDialog);
}

/** What the name of a style reads in a dialog, that of none included. */
export function choiceLabel(name: string): string {
	return name === NO_STYLE ? t("edit-styles.no-style") : styleLabel(name);
}
