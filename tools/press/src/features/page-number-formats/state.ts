import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, numberWithin, optionalFlag } from "../../model/arguments.ts";
import { carrySelection } from "../../model/carry-selection.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { acceptDialog, type CommandState } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, selection } from "../../model/document.ts";
import { updateContents } from "../../model/edit-contents.ts";
import { changeSections } from "../../model/edit-sections.ts";
import { headerAround } from "../../model/edited-header.ts";
import { fieldsIn } from "../../model/fields.ts";
import { layOut } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { numberedSections, takesNoNumbers } from "../../model/numbered-sections.ts";
import { openDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import {
	type ChapterSeparator,
	MOST_START,
	type PageNumbering,
	PLAIN_NUMBERING,
	separatorText,
	withPageNumbering,
} from "../../model/page-numbering.ts";
import { withPageReferences } from "../../model/page-references.ts";
import { sameWhere } from "../../model/places.ts";
import { cursorPlace } from "../../model/selection.ts";
import { NO_MARKS } from "../../model/shown-marks.ts";
import { t } from "../../text.ts";

const COMMAND = "insert.page-number-format";

/** The ways to write page numbers in the order the dialog lists them, each with its w:numFmt. */
const WRITTEN_FORMATS = {
	"1, 2, 3": "decimal",
	"- 1 -, - 2 -, - 3 -": "numberInDash",
	"a, b, c": "lowerLetter",
	"A, B, C": "upperLetter",
	"i, ii, iii": "lowerRoman",
	"I, II, III": "upperRoman",
} as const;

type NumberFormat = keyof typeof WRITTEN_FORMATS;

export const FORMATS: readonly NumberFormat[] = [
	"1, 2, 3",
	"- 1 -, - 2 -, - 3 -",
	"a, b, c",
	"A, B, C",
	"i, ii, iii",
	"I, II, III",
];

/** The styles that chapters may start with, by the levels of their headings from 1. */
export const CHAPTER_STYLES = [
	...["Heading 1", "Heading 2", "Heading 3"],
	...["Heading 4", "Heading 5", "Heading 6"],
	...["Heading 7", "Heading 8", "Heading 9"],
];

/** What may stand between a chapter's number and a page's, each with its w:chapSep. */
const WRITTEN_SEPARATORS = {
	hyphen: "hyphen",
	"full stop": "period",
	colon: "colon",
	"em dash": "emDash",
	"en dash": "enDash",
} as const satisfies Record<string, ChapterSeparator>;

type Separator = keyof typeof WRITTEN_SEPARATORS;

export const SEPARATORS: readonly Separator[] = [
	"hyphen",
	"full stop",
	"colon",
	"em dash",
	"en dash",
];

const CONTINUE = "Continue from previous section";
export const START_AT = "Start at";
export const NUMBERINGS = [CONTINUE, START_AT] as const;

/** The number that a section starts at where none is given. */
export const USUAL_START = 1;

/** What Page Number Format sets. */
export interface NumberSettings {
	readonly format: NumberFormat;
	readonly chapter: boolean;
	readonly chapterStyle: string;
	readonly separator: Separator;
	readonly numbering: (typeof NUMBERINGS)[number];
	/** The first page's number, or undefined where the numbers go on from the section before. */
	readonly startAt: number | undefined;
}

/** The name the dialog gives a w:numFmt, that of plain numbers for one it does not list. */
function formatNamed(written: string): NumberFormat {
	return FORMATS.find((name) => WRITTEN_FORMATS[name] === written) ?? "1, 2, 3";
}

/** What Page Number Format opens with: how the first section that it is for numbers its pages. */
export function openedNumbers(): NumberSettings {
	const [section] = numberedSections(currentDocument());
	const { format, chapter, start } = section?.numbering ?? PLAIN_NUMBERING;
	const separator = SEPARATORS.find((name) => WRITTEN_SEPARATORS[name] === chapter?.separator);
	return {
		format: formatNamed(format),
		chapter: chapter !== undefined,
		chapterStyle: `Heading ${chapter?.level ?? 1}`,
		separator: separator ?? "hyphen",
		numbering: start === undefined ? CONTINUE : START_AT,
		startAt: start,
	};
}

/** The first page's number that arguments give, or undefined where they leave it out. */
function startArgument({ startAt }: Arguments): number | undefined {
	const field = t("page-number-formats.numbering-Start at");
	const message = t("problem.field-between", { field, least: 0, most: MOST_START });
	const given = numberWithin(startAt, [0, MOST_START], message);
	if (given !== undefined && !Number.isInteger(given)) throw new Error(message);
	return given;
}

/** The settings that arguments give, those of the section where they leave one out. A number to start at chooses Start at. */
function numberSettings(args: Arguments): NumberSettings {
	const opened = openedNumbers();
	const startAt = startArgument(args);
	const usual = startAt === undefined ? opened.numbering : START_AT;
	const numbering = choice(args, "numbering", { choices: NUMBERINGS, usual });
	const start = startAt ?? opened.startAt ?? USUAL_START;
	return {
		format: choice(args, "format", { choices: FORMATS, usual: opened.format }),
		chapter: optionalFlag(args, "chapter") ?? opened.chapter,
		chapterStyle: choice(args, "chapterStyle", {
			choices: CHAPTER_STYLES,
			usual: opened.chapterStyle,
		}),
		separator: choice(args, "separator", { choices: SEPARATORS, usual: opened.separator }),
		numbering,
		startAt: numbering === START_AT ? start : undefined,
	};
}

/** How a section numbers its pages once the settings are its own. A format that the dialog does not list stays until another is chosen. */
function numberingOf(settings: NumberSettings, { format }: PageNumbering): PageNumbering {
	const isKept = formatNamed(format) === settings.format;
	return {
		format: isKept ? format : WRITTEN_FORMATS[settings.format],
		start: settings.startAt,
		chapter: settings.chapter
			? {
					level: CHAPTER_STYLES.indexOf(settings.chapterStyle) + 1,
					separator: WRITTEN_SEPARATORS[settings.separator],
				}
			: undefined,
	};
}

/** A package whose tables of contents and references to pages read the numbers that the pages show. */
function withNumbersFollowed(pack: OfficePackage): OfficePackage {
	const every = { isWhole: false, isChosen: () => true };
	const listed = updateContents(openDocument(pack), selection(), every);
	return withPageReferences(layOut(openDocument(listed.pack), NO_MARKS));
}

function numberPages(settings: NumberSettings): void {
	const before = currentDocument();
	const numbered = changeSections(before, numberedSections(before), (setup, { numbering }) =>
		withPageNumbering(setup, numberingOf(settings, numbering)),
	);
	const pack = withNumbersFollowed(numbered);
	applyEdit({
		name: t("page-number-formats.title"),
		pack,
		selection: carrySelection(before, openDocument(pack), selection()),
		repeat: () => numberPages(settings),
	});
}

export const commands: Commands = {
	[COMMAND]: {
		run: (args) => numberPages(numberSettings(args)),
		disabled: takesNoNumbers,
		dialog: (typed) => ({ ...numberSettings(typed) }),
	},
};

// The interface

/** Whether Page Number Format is open. */
const [isNumberingPages, setNumberingPages] = createSignal(false);

export { isNumberingPages };

export function closeNumberFormat(): void {
	setNumberingPages(false);
}

/** Numbers the pages as the dialog says and closes it. On a problem it stays open and shows that. */
export function acceptNumbers(session: HeadlessSession, settings: NumberSettings): Promise<void> {
	return acceptDialog(session, COMMAND, { ...settings }, closeNumberFormat);
}

/** Two examples of a page's number after its chapter's. */
export function numberExamples({ separator }: NumberSettings): string {
	return t("page-number-formats.examples", {
		separator: separatorText(WRITTEN_SEPARATORS[separator]),
	});
}

/** Whether the cursor is in or beside a page number of a header or footer. */
function isAtPageNumber(): boolean {
	const document = currentDocument();
	const place = cursorPlace(selection());
	if (place === undefined || headerAround(document, place.in) === undefined) return false;
	return fieldsIn(document).some(({ code, paragraph, start, end }) => {
		const isHere =
			paragraph.number === place.paragraph && sameWhere(paragraph.story.where, place.in);
		return isHere && /^PAGE\b/i.test(code) && start <= place.offset && place.offset <= end;
	});
}

/** The item of Insert > Page Number that opens Page Number Format, and what a right-click on a page number offers. */
export function numberFormatActions({ disabled }: CommandState) {
	const open: MenuAction = {
		label: t("page-number-formats.open"),
		disabled: disabled.includes(COMMAND),
		run: () => setNumberingPages(true),
	};
	return { open, context: () => (isAtPageNumber() ? [open] : []) };
}
