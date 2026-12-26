import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { KEPT_OF_PARAGRAPH } from "../../model/apply-style.ts";
import { choice, optionalSettings } from "../../model/arguments.ts";
import { type Arguments, type Command, type Commands, Question } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, selection } from "../../model/document.ts";
import {
	formatParagraphs,
	hasNoParagraph,
	selectedParagraphs,
} from "../../model/format-paragraphs.ts";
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
import { sharedValues } from "../../shared/shared-values.ts";
import { t } from "../../text.ts";

const FORMAT = "format.paragraph";
const RESET = "paragraph.reset";
const SET_DEFAULT = "format.paragraph-default";

/** The documents that a default can be set for. */
export const SCOPES = ["document", "new-documents"] as const;

export type Scope = (typeof SCOPES)[number];

/** The settings that are disabled in the dialog for the selected paragraphs. */
export function lockedSettings() {
	const document = currentDocument();
	const { looks } = document;
	const paragraphs = selectedParagraphs();
	return {
		outlineLevel: paragraphs.some((block) => isInHeadingStyle(looks.paragraph(block).style)),
		tightWrap: !paragraphs.every((block) => canWrapTight(document, block)),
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

const format: Command = {
	run(args) {
		const given = givenSettings(args, openedSettings());
		const change = givenChange(currentDocument(), given);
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
		const settings = defaultSettings(optionalSettings(args, "settings") ?? {});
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
