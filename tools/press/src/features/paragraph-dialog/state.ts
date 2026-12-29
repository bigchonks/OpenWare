import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { KEPT_OF_PARAGRAPH } from "../../model/apply-style.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { acceptDialog, type CommandState, commandActions } from "../../model/command-actions.ts";
import { defaultCommand, type Scope } from "../../model/default-command.ts";
import { currentDocument } from "../../model/document.ts";
import {
	formatParagraphs,
	hasNoParagraph,
	selectedParagraphs,
} from "../../model/format-paragraphs.ts";
import { acceptFormat, formatTarget } from "../../model/format-target.ts";
import {
	canWrapTight,
	givenChange,
	isInHeadingStyle,
	readyFor,
} from "../../model/given-paragraph.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { keepParagraphDefault } from "../../model/new-document-defaults.ts";
import { withNormalSettings } from "../../model/normal-style.ts";
import { type GivenSettings, givenSettings } from "../../model/paragraph-arguments.ts";
import { closeParagraphDialog, paragraphDialogAction } from "../../model/paragraph-dialog.ts";
import { readParagraphLook } from "../../model/paragraph-look.ts";
import { type ShownSettings, settingsOf, withTyped } from "../../model/paragraph-settings.ts";
import { withOnly } from "../../model/properties.ts";
import { view } from "../../model/view.ts";
import { sharedValues } from "../../shared/shared-values.ts";
import { t } from "../../text.ts";

const FORMAT = "format.paragraph";
const RESET = "paragraph.reset";
const SET_DEFAULT = "format.paragraph-default";

/** The settings that do not go on the selected paragraphs. */
function lockedForSelection() {
	const document = currentDocument();
	const { looks } = document;
	const paragraphs = selectedParagraphs();
	return {
		outlineLevel: paragraphs.some((block) => isInHeadingStyle(looks.paragraph(block).style)),
		tightWrap: !paragraphs.every((block) => canWrapTight(document, block)),
	};
}

/** The settings that are disabled in the dialog, which tells nothing of the text round a style's paragraphs. */
export function lockedSettings() {
	const target = formatTarget();
	if (target === null) return lockedForSelection();
	return { outlineLevel: target.isHeading(), tightWrap: true };
}

// The dialog

/** The settings that the selected paragraphs have, blank where they differ. */
function selectedSettings(): ShownSettings {
	const { looks } = currentDocument();
	const all = selectedParagraphs().map((block) => settingsOf(looks.paragraph(block).look));
	const [first = settingsOf(readParagraphLook(new Map())), ...others] = all;
	return sharedValues(first, others);
}

function settingsWith(opened: ShownSettings, typed: Arguments): ShownSettings {
	return withTyped(opened, givenSettings(typed, opened));
}

/** What the dialog shows once `typed` is typed into it: the settings of the style that it is for, or of the selected paragraphs. */
export function shownSettings(typed: Arguments): ShownSettings {
	return settingsWith(formatTarget()?.shown().paragraph ?? selectedSettings(), typed);
}

// The commands

const format: Command = {
	run(args) {
		const given = givenSettings(args, selectedSettings());
		const change = givenChange(currentDocument(), given);
		formatParagraphs(t("paragraph.title"), change, readyFor(given));
	},
	disabled: () => hasNoParagraph() || view() === "outline",
	dialog: (typed) => ({ ...settingsWith(selectedSettings(), typed) }),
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

/** What Normal takes of the dialog: all that it shows but what is blank and what is about the selected paragraphs alone. */
function defaultSettings(typed: Arguments): GivenSettings {
	const {
		collapsed: _,
		tightWrap: __,
		outlineLevel,
		...others
	} = settingsWith(selectedSettings(), typed);
	const shown = lockedForSelection().outlineLevel ? others : { ...others, outlineLevel };
	return Object.fromEntries(Object.entries(shown).filter(([, value]) => value !== null));
}

const setDefault = defaultCommand({
	name: () => t("paragraph.set-default"),
	question: defaultQuestion,
	settingsOf: (typed) => ({ ...defaultSettings(typed) }),
	give: withNormalSettings,
	keep: keepParagraphDefault,
	disabled: hasNoParagraph,
});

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

/** Sets what is typed in both tabs on the style that the dialog is for, or on the paragraphs. */
export function acceptParagraph(session: HeadlessSession, typed: Arguments): Promise<void> {
	const dialog = {
		command: FORMAT,
		part: "paragraph",
		typed,
		close: closeParagraphDialog,
	} as const;
	return acceptFormat(session, dialog);
}

/** Makes what the dialog shows the default of some documents. */
export function acceptDefault(
	session: HeadlessSession,
	settings: Arguments,
	scope: Scope,
): Promise<void> {
	return acceptDialog(session, SET_DEFAULT, { settings, scope }, closeParagraphDialog);
}
