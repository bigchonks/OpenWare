import { choice, numberFrom, optionalFlag, optionalText } from "../../model/arguments.ts";
import { withNotesPage } from "../../model/change-notes.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import {
	DATE_FORMAT_COUNT,
	DATE_LANGUAGES,
	type DateLanguage,
	dateLanguage,
	dateText,
	dateTexts,
} from "../../model/date-text.ts";
import { changeSlides, documentPackage, isSelected, notesSelection } from "../../model/document.ts";
import {
	type FooterContent,
	type Footers,
	withFooters,
	withPatternFooters,
} from "../../model/footers.ts";
import { editedText } from "../../model/object-selection.ts";
import {
	findPart,
	type OfficePackage,
	readPart,
	relatedPart,
	withPart,
} from "../../model/package.ts";
import { withHandoutMaster, withNotesMaster } from "../../model/page-masters.ts";
import { type Layout, readPresentation } from "../../model/presentation.ts";
import { withSlideRoot } from "../../model/remove-objects.ts";
import type { FooterType } from "../../model/shown-footers.ts";
import { onSlide } from "../../model/slide-command.ts";
import { dateField, numberField } from "../../model/text-field.ts";
import { insertField, typeOverSelected } from "../../model/type-text.ts";
import { t } from "../../text.ts";

/** The languages of the date formats, in the order that lists show them, with the names they show. */
const LANGUAGE_LABELS = {
	"English (United Kingdom)": "date-time.english-uk",
	"English (United States)": "date-time.english-us",
} as const;
const LANGUAGES = ["English (United Kingdom)", "English (United States)"] as const;

const UPDATES = ["automatic", "fixed"] as const;

/** Which slides the Slide tab's buttons apply its settings to. */
type Target = "selected" | "all";
const TARGETS: readonly Target[] = ["selected", "all"];

/** The type that Office Open XML gives the layout Title Slide. */
const TITLE_SLIDE = "title";

/** What the settings of a date have in common: its format, by its position from 1, in a language. */
interface DateFormat {
	readonly format: number;
	readonly language: DateLanguage;
}

/** The settings of Date and time, which both tabs have. */
export interface DateSettings extends DateFormat {
	readonly dateTime: boolean;
	readonly update: (typeof UPDATES)[number];
	readonly fixedDate: string;
}

/** The settings of Footer, which both tabs have. */
export interface FooterSettings {
	readonly footer: boolean;
	readonly footerText: string;
}

/** What the Slide tab holds. */
export interface SlideSettings extends DateSettings, FooterSettings {
	readonly slideNumber: boolean;
	readonly notOnTitle: boolean;
}

/** What the Notes and Handouts tab holds. */
export interface NotesSettings extends DateSettings, FooterSettings {
	readonly header: boolean;
	readonly headerText: string;
	readonly pageNumber: boolean;
}

/** What the Date and Time dialog holds. */
export interface DateTimeSettings extends DateFormat {
	readonly update: boolean;
}

export const headerFooterDialog = commandDialog();
export const dateTimeDialog = commandDialog();

/** The languages to choose one of, with the names they show. */
export function languageChoices(): { value: DateLanguage; label: string }[] {
	return LANGUAGES.map((value) => ({ value, label: t(LANGUAGE_LABELS[value]) }));
}

/** The date and time now in each of the formats of a language. */
export function datesNow(language: DateLanguage): string[] {
	return dateTexts(new Date(), DATE_LANGUAGES[language]);
}

function dateNow({ format, language }: DateFormat): string {
	return dateText(new Date(), format, DATE_LANGUAGES[language]);
}

// Settings

function askedFormat(args: Arguments): DateFormat {
	const usual = dateLanguage(navigator.language);
	const { format = 1 } = args;
	return {
		format: numberFrom({ format }, "format", { least: 1, most: DATE_FORMAT_COUNT }),
		language: choice(args, "language", { choices: LANGUAGES, usual }),
	};
}

function askedDate(args: Arguments): DateSettings {
	const { format, language } = askedFormat(args);
	return {
		dateTime: optionalFlag(args, "dateTime") ?? false,
		update: choice(args, "update", { choices: UPDATES, usual: "automatic" }),
		format,
		language,
		fixedDate: optionalText(args, "fixedDate") ?? dateNow({ format: 1, language }),
	};
}

function askedFooter(args: Arguments): FooterSettings {
	return {
		footer: optionalFlag(args, "footer") ?? false,
		footerText: optionalText(args, "footerText") ?? "",
	};
}

/** The settings of the Slide tab that arguments ask for, or those it opens with. Throws when they hold anything else. */
export function slideSettings(args: Arguments = {}): SlideSettings {
	return {
		...askedDate(args),
		slideNumber: optionalFlag(args, "slideNumber") ?? false,
		...askedFooter(args),
		notOnTitle: optionalFlag(args, "notOnTitle") ?? false,
	};
}

/** The settings of the Notes and Handouts tab that arguments ask for, or those it opens with. Throws when they hold anything else. */
export function notesSettings(args: Arguments = {}): NotesSettings {
	return {
		...askedDate(args),
		header: optionalFlag(args, "header") ?? false,
		headerText: optionalText(args, "headerText") ?? "",
		pageNumber: optionalFlag(args, "pageNumber") ?? true,
		...askedFooter(args),
	};
}

/** The settings of the Date and Time dialog that arguments ask for, or those it opens with. Throws when they hold anything else. */
export function dateTimeSettings(args: Arguments = {}): DateTimeSettings {
	return { ...askedFormat(args), update: optionalFlag(args, "update") ?? false };
}

// Headers and footers

/** Makes the date field that shows the date in a format of a language. */
function dateFieldIn({ format, language }: DateFormat): Exclude<FooterContent, string> {
	const now = new Date();
	return (properties) => dateField({ format, language: DATE_LANGUAGES[language] }, now, properties);
}

function dateContent(settings: DateSettings): FooterContent | null {
	if (!settings.dateTime) return null;
	return settings.update === "fixed" ? settings.fixedDate : dateFieldIn(settings);
}

/** What the settings that both tabs have show, and the number of the slide or page where that is on. */
function sharedFooters(settings: DateSettings & FooterSettings, hasNumber: boolean): Footers {
	return new Map<FooterType, FooterContent | null>([
		["dt", dateContent(settings)],
		["ftr", settings.footer ? settings.footerText : null],
		["sldNum", hasNumber ? numberField : null],
	]);
}

function notesFooters(settings: NotesSettings): Footers {
	return new Map<FooterType, FooterContent | null>([
		["hdr", settings.header ? settings.headerText : null],
		...sharedFooters(settings, settings.pageNumber),
	]);
}

/** The same headers and footers with none of them showing. */
function hidden(footers: Footers): Footers {
	return new Map([...footers.keys()].map((type) => [type, null]));
}

/** The package with the headers and footers that a layout or master gives new slides or pages. */
function withPattern(pack: OfficePackage, path: string, footers: Footers): OfficePackage {
	return withPart(pack, path, withPatternFooters(readPart(pack, path), footers));
}

function applyToSlides(args: Arguments): void {
	const settings = slideSettings(args);
	const target = choice(args, "apply", { choices: TARGETS, usual: "all" });
	const pack = documentPackage();
	if (pack === null) return;
	const footers = sharedFooters(settings, settings.slideNumber);
	const footersOf = ({ type }: Layout) =>
		settings.notOnTitle && type === TITLE_SLIDE ? hidden(footers) : footers;
	const { slides, masters } = readPresentation(pack);
	const changed = slides
		.filter((slide) => target === "all" || isSelected(slide))
		.reduce((current, { path, layout }) => {
			const root = withFooters(readPart(current, path), layout.root, footersOf(layout));
			return withSlideRoot(current, path, root);
		}, pack);
	const layouts = target === "all" ? masters.flatMap((master) => master.layouts) : [];
	changeSlides(
		layouts.reduce(
			(current, layout) => withPattern(current, layout.path, footersOf(layout)),
			changed,
		),
	);
}

/** The package with headers and footers on the notes page of the slide at `slidePath`, which gets one if it has none. */
function withNotesFooters(
	start: OfficePackage,
	slidePath: string,
	footers: Footers,
): OfficePackage {
	const { pack, path } = withNotesPage(start, slidePath);
	const master = findPart(pack, relatedPart(pack, path, "notesMaster") ?? "");
	const root = readPart(pack, path);
	return withSlideRoot(pack, path, withFooters(root, master ?? root, footers));
}

function applyToNotes(args: Arguments): void {
	const footers = notesFooters(notesSettings(args));
	const start = documentPackage();
	if (start === null) return;
	const notes = withNotesMaster(start);
	const handouts = withHandoutMaster(notes.pack);
	const masters = [notes.path, handouts.path].reduce(
		(pack, path) => withPattern(pack, path, footers),
		handouts.pack,
	);
	changeSlides(
		readPresentation(masters).slides.reduce(
			(pack, { path }) => withNotesFooters(pack, path, footers),
			masters,
		),
	);
}

// In text

/** Throws unless a text cursor says where to insert something. */
function needCursor(): void {
	if (editedText() === null && notesSelection() === null) throw new Error(t("problem.no-cursor"));
}

function insertNumber(): void {
	needCursor();
	insertField(numberField);
}

function insertDate(args: Arguments): void {
	const settings = dateTimeSettings(args);
	needCursor();
	if (settings.update) insertField(dateFieldIn(settings));
	else typeOverSelected(dateNow(settings));
}

export const commands: Commands = {
	"insert.header-footer": {
		...onSlide(applyToSlides),
		dialog: (typed) => ({
			...slideSettings(typed),
			apply: choice(typed, "apply", { choices: TARGETS, usual: "all" }),
		}),
	},
	"insert.header-footer-notes": {
		...onSlide(applyToNotes),
		dialog: (typed) => ({ ...notesSettings(typed) }),
	},
	"insert.slide-number": onSlide(insertNumber),
	"insert.date-time": {
		...onSlide(insertDate),
		dialog: (typed) => ({ ...dateTimeSettings(typed) }),
	},
};
