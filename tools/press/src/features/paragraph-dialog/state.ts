import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { KEPT_OF_PARAGRAPH } from "../../model/apply-style.ts";
import { choice } from "../../model/arguments.ts";
import { type Arguments, type Command, type Commands, Question } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { objectNamed } from "../../model/delete-objects.ts";
import { applyEdit, currentDocument, selection } from "../../model/document.ts";
import {
	formatParagraphs,
	hasNoParagraph,
	selectedParagraphs,
} from "../../model/format-paragraphs.ts";
import type { ParagraphData } from "../../model/looks.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { keepParagraphDefault } from "../../model/new-document-defaults.ts";
import { withNormalSettings } from "../../model/normal-style.ts";
import { type GivenSettings, givenSettings } from "../../model/paragraph-arguments.ts";
import { closeParagraphDialog, paragraphDialogAction } from "../../model/paragraph-dialog.ts";
import { readParagraphLook } from "../../model/paragraph-look.ts";
import {
	type ParagraphSettings,
	type ShownSettings,
	settingsOf,
	withSettings,
	withTyped,
} from "../../model/paragraph-settings.ts";
import { withOnly } from "../../model/properties.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import { WORD_2012, withIgnorable } from "../../model/with-ignorable.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { sharedValues } from "./logic/shared-values.ts";

const FORMAT = "format.paragraph";
const RESET = "paragraph.reset";
const SET_DEFAULT = "format.paragraph-default";

/** The documents that a default can be set for. */
export const SCOPES = ["document", "new-documents"] as const;

export type Scope = (typeof SCOPES)[number];

/** The built-in heading styles, which set the outline level themselves. */
const HEADING_STYLE = /^Heading [1-9]$/;

const BODY_TEXT = "Body Text";

// What applies

/** Whether a paragraph is in a heading style, so that its outline level is not its own to set. */
function isInHeadingStyle(style: string): boolean {
	return HEADING_STYLE.test(style);
}

/** Whether tight text around it can follow a paragraph's lines: in a text box without fill and outline. */
function canWrapTight({ story: { where } }: ParagraphBlock): boolean {
	if (where === null || !("object" in where)) return false;
	const box = objectNamed(currentDocument(), where.object)?.drawing;
	return box?.fill.kind === "none" && box.line.kind === "none";
}

/** The settings that are disabled in the dialog for the selected paragraphs. */
export function lockedSettings() {
	const { looks } = currentDocument();
	const paragraphs = selectedParagraphs();
	return {
		outlineLevel: paragraphs.some((block) => isInHeadingStyle(looks.paragraph(block).style)),
		tightWrap: !paragraphs.every(canWrapTight),
	};
}

/** Settings without those that a paragraph cannot take: an outline level where its style sets that, collapsing without one, and a tight wrap outside a clear text box. */
function takenSettings(
	after: ParagraphSettings,
	before: ParagraphSettings,
	{ style, block }: { readonly style: string; readonly block: ParagraphBlock },
): ParagraphSettings {
	const outlineLevel = isInHeadingStyle(style) ? before.outlineLevel : after.outlineLevel;
	return {
		...after,
		outlineLevel,
		collapsed: outlineLevel === BODY_TEXT ? before.collapsed : after.collapsed,
		tightWrap: canWrapTight(block) ? after.tightWrap : before.tightWrap,
	};
}

// The dialog

/** What the dialog shows as it opens: what the selected paragraphs have, blank where they differ. */
function openedSettings(): ShownSettings {
	const { looks } = currentDocument();
	const all = selectedParagraphs().map((block) => settingsOf(looks.paragraph(block).look));
	const [first = settingsOf(readParagraphLook(new Map())), ...others] = all;
	return sharedValues(first, others);
}

/** What the dialog shows once `typed` is typed into it. */
export function shownSettings(typed: Arguments): ShownSettings {
	const opened = openedSettings();
	return withTyped(opened, givenSettings(typed, opened));
}

// The commands

/** The root of a part with the prefix that a collapsed heading is written with, where one is. */
function readyFor({ collapsed }: GivenSettings): (root: XmlElement) => XmlElement {
	return (root) => (collapsed === undefined ? root : withIgnorable(root, "w15", WORD_2012));
}

const format: Command = {
	run(args) {
		const given = givenSettings(args, openedSettings());
		const change = (own: XmlElement, data: ParagraphData, block: ParagraphBlock) => {
			const before = settingsOf(data.look);
			const after = takenSettings(withTyped(before, given), before, { style: data.style, block });
			return withSettings(own, before, after);
		};
		formatParagraphs(t("paragraph.title"), change, readyFor(given));
	},
	disabled: hasNoParagraph,
	dialog: (typed) => ({ ...shownSettings(typed) }),
};

/** What Reset Paragraph Formatting leaves of a paragraph's own properties: its style, and what is no formatting of the paragraph. */
const KEPT = ["w:pStyle", ...KEPT_OF_PARAGRAPH];

const reset: Command = {
	run() {
		formatParagraphs(t("paragraph.reset"), (own) => {
			const kept = withOnly(own, KEPT);
			return kept.children.length === own.children.length ? own : kept;
		});
	},
	disabled: hasNoParagraph,
};

/** The question that Set As Default asks. */
export function defaultQuestion(): string {
	return t("paragraph.default-question");
}

function settingsArgument({ settings = {} }: Arguments): Arguments {
	if (typeof settings === "object" && settings !== null && !Array.isArray(settings)) {
		return { ...settings };
	}
	throw new Error(t("problem.settings"));
}

/** What Normal takes of the dialog: all that it shows but what is blank and what is about the selected paragraphs alone. */
function defaultSettings(typed: Arguments): GivenSettings {
	const { collapsed: _, tightWrap: __, outlineLevel, ...others } = shownSettings(typed);
	const shown = lockedSettings().outlineLevel ? others : { ...others, outlineLevel };
	return Object.fromEntries(Object.entries(shown).filter(([, value]) => value !== null));
}

/** Puts settings into the document's Normal style, as one step of Undo. */
function setNormal(settings: GivenSettings): void {
	applyEdit({
		name: t("paragraph.set-default"),
		pack: withNormalSettings(currentDocument(), settings),
		selection: selection(),
		repeat: () => setNormal(settings),
	});
}

const setDefault: Command = {
	async run(args) {
		const settings = defaultSettings(settingsArgument(args));
		const scope = choice(args, "scope", { choices: SCOPES, usual: undefined });
		if (scope === undefined) throw new Question(defaultQuestion());
		setNormal(settings);
		if (scope === "new-documents") await keepParagraphDefault(settings);
	},
	disabled: hasNoParagraph,
};

export const commands: Commands = {
	[FORMAT]: format,
	[RESET]: reset,
	[SET_DEFAULT]: setDefault,
};

/** The items of the Format menu and of a right-click on text, and the key of one, as the session's state has them now. */
export function paragraphActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	return {
		open: paragraphDialogAction(state, t("paragraph.title")),
		reset: plain(RESET, t("paragraph.reset"), "Ctrl+Q"),
	} satisfies Readonly<Record<string, MenuAction>>;
}

/** Runs a command of the dialog with what is typed in it, and closes it. On a problem it stays open and shows that. */
async function accept(session: HeadlessSession, command: string, args: Arguments): Promise<void> {
	try {
		await session.run(command, args);
		closeParagraphDialog();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

/** Sets what is typed in both tabs on the paragraphs. */
export function acceptParagraph(session: HeadlessSession, typed: Arguments): Promise<void> {
	return accept(session, FORMAT, typed);
}

/** Makes what the dialog shows the default of some documents. */
export function acceptDefault(
	session: HeadlessSession,
	settings: Arguments,
	scope: Scope,
): Promise<void> {
	return accept(session, SET_DEFAULT, { settings, scope });
}
