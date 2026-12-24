import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, optionalText } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { changeListFormat } from "../../model/format-lists.ts";
import { hasNoParagraph } from "../../model/format-paragraphs.ts";
import {
	ALIGNMENTS,
	type LabelAlignment,
	type LabelFormat,
	labelFormat,
	WRITTEN_ALIGNMENTS,
	withLabelFormat,
} from "../../model/label-format.ts";
import { ListChoices, NO_LIST } from "../../model/list-choices.ts";
import { commonKey, selectedLevels, usedLevels } from "../../model/list-levels.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import {
	FIRST_NUMBER,
	NUMBER_LIBRARY,
	NUMBER_STYLES,
	type NumberStyle,
	USUAL_NUMBER_STYLE,
	writtenFormat,
} from "../../model/number-library.ts";
import { bulletLabel, type ListLevel } from "../../model/numbering.ts";
import {
	levelNumberFormat,
	libraryKey,
	libraryNumberFormat,
	NUMBER,
	numberFormatText,
	numberKey,
	numberName,
	ownNumberFormat,
	sampleLabels,
} from "../../model/numbers.ts";
import { element } from "../../model/xml.ts";
import { t } from "../../text.ts";

const NUMBERING = "paragraph.numbering";
const DEFINE = "list.define-number";
const LONGEST_FORMAT = 255;

const choices = new ListChoices({
	name: () => t("numbering.numbering"),
	library: new Map(NUMBER_LIBRARY.map((number) => [number.name, libraryNumberFormat(number)])),
	isKind: (level) => bulletLabel(level) === undefined,
	keyOf: numberKey,
	nameOf: numberFormatText,
	formatOf: levelNumberFormat,
});

/** Starts a session with the numbers chosen before it forgotten. */
export function startNumberChoices(): void {
	choices.start();
}

/** What Define New Number Format sets. */
export interface NumberSettings {
	readonly numberStyle: NumberStyle;
	/** The number and the text around it, %1 standing for the number. */
	readonly format: string;
	readonly alignment: LabelAlignment;
	readonly font: LabelFormat;
}

/** What Define New Number Format opens with. */
export const USUAL_SETTINGS: NumberSettings = {
	numberStyle: USUAL_NUMBER_STYLE,
	format: FIRST_NUMBER.text,
	alignment: "Left",
	font: {},
};

/** A number format: one line of text that holds the number once and no other level's. */
function formatArgument(args: Arguments): string {
	const format = optionalText(args, "format") ?? USUAL_SETTINGS.format;
	const numbers = format.match(/%[1-9]/g) ?? [];
	const isFormat = numbers.length === 1 && numbers[0] === NUMBER && !/[\p{Cc}\p{Cs}]/u.test(format);
	if (isFormat && format.length <= LONGEST_FORMAT) return format;
	throw new Error(t("problem.number-format", { most: LONGEST_FORMAT }));
}

function numberSettings(args: Arguments): NumberSettings {
	const { numberStyle, alignment } = USUAL_SETTINGS;
	return {
		numberStyle: choice(args, "numberStyle", { choices: NUMBER_STYLES, usual: numberStyle }),
		format: formatArgument(args),
		alignment: choice(args, "alignment", { choices: ALIGNMENTS, usual: alignment }),
		font: labelFormat(args, "font"),
	};
}

/** Gives the paragraphs' lists a number format of the user's own, and notes it as the last one chosen. */
function defineNumber(settings: NumberSettings): void {
	const { numberStyle, format, alignment, font } = settings;
	const command = { name: t("numbering.define"), repeat: () => defineNumber(settings) };
	const parts = {
		style: numberStyle,
		text: format,
		align: WRITTEN_ALIGNMENTS[alignment],
		look: withLabelFormat(element("w:rPr"), font),
	};
	changeListFormat(command, ownNumberFormat(parts));
	choices.noteChosen();
}

const define: Command = {
	run: (args) => defineNumber(numberSettings(args)),
	disabled: hasNoParagraph,
	dialog: (typed) => ({ ...numberSettings(typed) }),
};

export const commands: Commands = { [NUMBERING]: choices.command(), [DEFINE]: define };

/** What the first numbers of a list with those settings read. */
export function previewLabels({ numberStyle, format }: NumberSettings): string[] {
	return sampleLabels(writtenFormat(numberStyle), format);
}

/** Whether the Define New Number Format dialog is open. */
const [definingNumber, setDefiningNumber] = createSignal(false);

export { definingNumber };

/** Closes the Define New Number Format dialog. */
export function closeDefineNumber(): void {
	setDefiningNumber(false);
}

/** Makes the number format that the dialog asks for. A problem stays in the session's state for the dialog to show. */
export async function acceptNumber(
	session: HeadlessSession,
	settings: NumberSettings,
): Promise<void> {
	const isMade = await session.run(DEFINE, { ...settings }).then(
		() => true,
		() => false,
	);
	if (isMade) closeDefineNumber();
}

/** The number formats that the document uses and the library does not have. */
function documentFormats(): ListLevel[] {
	const known = new Set<string | undefined>(NUMBER_LIBRARY.map(libraryKey));
	return usedLevels(numberKey).filter((level) => !known.has(numberKey(level)));
}

/** The items of the Numbering menu: the library, the document's own formats and Define New Number Format. */
function numberItems(session: HeadlessSession, state: CommandState): MenuAction[] {
	const common = commonKey(numberKey);
	const item = (style: string, label: string, checked: boolean): MenuAction => ({
		label,
		checked,
		disabled: state.disabled.includes(NUMBERING),
		isChoice: true,
		run: () => void runCommand(session, NUMBERING, { style }),
	});
	const hasNone = selectedLevels().every((level) => level === undefined);
	const library = NUMBER_LIBRARY.map((number) =>
		item(number.name, number.name, common === libraryKey(number)),
	);
	const own = documentFormats().map((level) => {
		const label = t("numbering.document-format", { format: numberName(level) });
		return item(numberKey(level) ?? "", label, common === numberKey(level));
	});
	return [
		{
			label: t("numbering.library"),
			group: [item(NO_LIST, t("numbering.none"), hasNone), ...library],
		},
		...(own.length === 0 ? [] : [{ label: t("numbering.document"), group: own }]),
		{
			label: t("numbering.define"),
			disabled: state.disabled.includes(DEFINE),
			run: () => setDefiningNumber(true),
		},
	];
}

/** The Numbering button, and the submenu of the Format menu that its arrow opens too, as the session's state has them now. */
export function numberingActions(session: HeadlessSession, state: CommandState) {
	const { toggle } = commandActions(session, state);
	const label = t("numbering.numbering");
	return {
		button: toggle(NUMBERING, label),
		menu: {
			label,
			get submenu() {
				return numberItems(session, state);
			},
		},
	};
}
