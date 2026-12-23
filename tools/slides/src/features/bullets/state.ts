import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { choice, optionalNumberFrom, optionalText } from "../../model/arguments.ts";
import { type DrawnBullet, listKind } from "../../model/bullet.ts";
import { characterCode, codedCharacter } from "../../model/character-code.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import { currentSlide, documentPackage } from "../../model/document.ts";
import { fontArgument } from "../../model/fonts.ts";
import { formatParagraphs, paragraphsNow } from "../../model/format-paragraphs.ts";
import { canStepLevel, stepLevel, withListMark } from "../../model/lists.ts";
import { hexColour, namedColour, nameOfColour } from "../../model/named-colour.ts";
import { textObjects } from "../../model/object-selection.ts";
import {
	freePartPath,
	type OfficePackage,
	relateParts,
	withContentType,
	withPart,
} from "../../model/package.ts";
import { withBulletPart } from "../../model/paragraph-properties.ts";
import { noteRecentColour } from "../../model/recent-colours.ts";
import type { Session } from "../../model/session.ts";
import { symbolText } from "../../model/symbol-text.ts";
import { element, numberAttribute, type XmlElement } from "../../model/xml.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";
import { type PictureType, pictureType } from "./logic/picture-type.ts";

/** The least and most that the dialog's numbers take. */
export const SIZE_RANGE = { least: 25, most: 400 };
export const START_RANGE = { least: 1, most: 9999 };

/** The colour that follows the text's. */
export const AUTOMATIC = "Automatic";

/** The size of a new list's bullets, in percent of the text. */
const FULL_SIZE = 100;

/** The files that Picture offers. */
const PICTURES = [".png", ".jpg", ".jpeg", ".gif", ".bmp", ".svg"];

const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const SVG_NAMESPACE = "http://schemas.microsoft.com/office/drawing/2016/SVG/main";
const SVG_EXTENSION = "{96DAC541-7B7A-43D3-8B79-37D633B846F1}";

/** A bullet or numbering of the galleries, as paragraph properties hold it. */
interface ListStyle {
	readonly label: Parameters<typeof t>[0];
	readonly mark: XmlElement;
	readonly font?: XmlElement;
	/** What stands for it in a gallery. */
	readonly sample: string;
}

const ARIAL = { typeface: "Arial", panose: "020B0604020202020204", pitchFamily: 34, charset: 0 };
const COURIER = {
	typeface: "Courier New",
	panose: "02070309020205020404",
	pitchFamily: 49,
	charset: 0,
};
const WINGDINGS = { typeface: "Wingdings", pitchFamily: 2, charset: 2 };

function bulletStyle(
	label: ListStyle["label"],
	char: string,
	font: typeof ARIAL | typeof WINGDINGS,
) {
	return {
		label,
		mark: element("a:buChar", { char }),
		font: element("a:buFont", font),
		sample: symbolText(char, font.typeface),
	};
}

function numberStyle(label: ListStyle["label"], type: string, sample: string) {
	return {
		label,
		mark: element("a:buAutoNum", { type }),
		font: element("a:buFont", { typeface: "+mj-lt" }),
		sample,
	};
}

const NONE = { None: { label: "list.none", mark: element("a:buNone"), sample: "" } } as const;

/** The bullets by the names commands take, in the order the galleries show them. */
const BULLETS = {
	...NONE,
	"Filled Round Bullets": bulletStyle("bullets.filled-round", "•", ARIAL),
	"Hollow Round Bullets": bulletStyle("bullets.hollow-round", "o", COURIER),
	"Filled Square Bullets": bulletStyle("bullets.filled-square", "§", WINGDINGS),
	"Hollow Square Bullets": bulletStyle("bullets.hollow-square", "q", WINGDINGS),
	"Star Bullets": bulletStyle("bullets.star", "v", WINGDINGS),
	"Arrow Bullets": bulletStyle("bullets.arrow", "Ø", WINGDINGS),
	"Tick Bullets": bulletStyle("bullets.tick", "ü", WINGDINGS),
} as const satisfies Readonly<Record<string, ListStyle>>;

/** The numberings by the names commands take, in the order the galleries show them. */
const NUMBERINGS = {
	...NONE,
	"1. 2. 3.": numberStyle("numbering.arabic-period", "arabicPeriod", "1."),
	"1) 2) 3)": numberStyle("numbering.arabic-bracket", "arabicParenR", "1)"),
	"I. II. III.": numberStyle("numbering.roman-upper", "romanUcPeriod", "I."),
	"A. B. C.": numberStyle("numbering.alpha-upper", "alphaUcPeriod", "A."),
	"a) b) c)": numberStyle("numbering.alpha-bracket", "alphaLcParenR", "a)"),
	"a. b. c.": numberStyle("numbering.alpha-lower", "alphaLcPeriod", "a."),
	"i. ii. iii.": numberStyle("numbering.roman-lower", "romanLcPeriod", "i."),
} as const satisfies Readonly<Record<string, ListStyle>>;

const STYLES: Readonly<Record<ListStyleName, ListStyle>> = { ...BULLETS, ...NUMBERINGS };

export type ListStyleName = keyof typeof BULLETS | keyof typeof NUMBERINGS;

const BULLET_NAMES = Object.keys(BULLETS) as (keyof typeof BULLETS)[];
const NUMBERING_NAMES = Object.keys(NUMBERINGS) as (keyof typeof NUMBERINGS)[];
const STYLE_NAMES = Object.keys(STYLES) as ListStyleName[];

/** A style of the galleries, as the interface shows it. */
interface GalleryStyle {
	readonly name: ListStyleName;
	readonly label: string;
	readonly sample: string;
}

function galleryStyle(name: ListStyleName): GalleryStyle {
	const { label, sample } = STYLES[name];
	return { name, label: t(label), sample };
}

/** The bullets, or the numberings, that a gallery offers. */
export function galleryStyles(kind: "bullet" | "number"): GalleryStyle[] {
	return kind === "bullet"
		? BULLET_NAMES.map((name) => galleryStyle(name))
		: NUMBERING_NAMES.map((name) => galleryStyle(name));
}

export function isNumbering(style: ListStyleName | ""): boolean {
	return style !== "" && listKind(STYLES[style]) === "number";
}

/** Settings of the Bullets and Numbering dialog that a person gave, those left out undefined. */
export interface ListSettings {
	readonly style?: ListStyleName | undefined;
	/** In percent of the text. */
	readonly size?: number | undefined;
	/** Automatic, or a colour as commands name it. */
	readonly colour?: string | undefined;
	readonly startAt?: number | undefined;
	/** The code point in hex of a character that is the bullet in place of a style's. */
	readonly character?: string | undefined;
	/** That character's font; the text's when left out. */
	readonly font?: string | undefined;
}

/** What the dialog shows, with settings that differ between paragraphs blank: null for a number, and else empty. */
export interface ShownList {
	readonly style: ListStyleName | "";
	readonly size: number | null;
	readonly colour: string;
	readonly startAt: number | null;
	readonly character: string;
	readonly font: string;
}

/** A command that formats paragraphs, and so is disabled while there are none. */
function onParagraphs(run: Command["run"]): Command {
	return { run, disabled: () => textObjects().length === 0 };
}

/** Whether there are paragraphs that commands act on, all of them with a bullet, or with a number. */
function isListed(kind: "bullet" | "number"): boolean {
	const paragraphs = paragraphsNow();
	return paragraphs.length > 0 && paragraphs.every(({ bullet }) => listKind(bullet) === kind);
}

/** The number a numbered paragraph's list starts at. */
function startOf({ mark }: DrawnBullet): number {
	return numberAttribute(mark, "startAt", START_RANGE.least);
}

/** The bullet, number or none that settings give a paragraph, or undefined when they leave it as it is. */
function markFor(
	{ style, character, startAt }: ListSettings,
	bullet: DrawnBullet,
): XmlElement | undefined {
	const char = character === undefined ? undefined : codedCharacter(character);
	if (char !== undefined) return element("a:buChar", { char });
	const mark = style === undefined ? bullet.mark : STYLES[style].mark;
	if (mark?.name !== "a:buAutoNum") return style === undefined ? undefined : mark;
	const first = startAt ?? startOf(bullet);
	const { type } = mark.attributes;
	return element("a:buAutoNum", { type, startAt: first === 1 ? undefined : first });
}

function fontFor({ style, character, font }: ListSettings): XmlElement | undefined {
	if (character === undefined) return style && STYLES[style].font;
	return font === undefined ? element("a:buFontTx") : element("a:buFont", { typeface: font });
}

function colourFor(name: string | undefined): XmlElement | undefined {
	if (name === undefined) return undefined;
	if (name === AUTOMATIC) return element("a:buClrTx");
	const colour = namedColour(name);
	if (colour === undefined) throw new Error(t("problem.colour", { name }));
	return element("a:buClr", {}, [colour]);
}

function sizeFor(size: number | undefined): XmlElement | undefined {
	return size === undefined ? undefined : element("a:buSzPct", { val: Math.round(size * 1000) });
}

/** Gives the paragraphs the settings that are given; the rest stay. */
function applySettings(settings: ListSettings): void {
	if (Object.values(settings).every((setting) => setting === undefined)) return;
	const { colour, size } = settings;
	const parts = [fontFor(settings), colourFor(colour), sizeFor(size)];
	const given = parts.filter((part) => part !== undefined);
	formatParagraphs((properties, paragraph) => {
		const mark = markFor(settings, paragraph.bullet);
		const marked = mark === undefined ? properties : withListMark(properties, paragraph, mark);
		return given.reduce(withBulletPart, marked);
	});
	const hex = hexColour(colour ?? "");
	if (hex !== undefined) noteRecentColour(hex);
}

/** The number that Start at takes. Throws when an argument holds anything else. */
function startArgument(args: Arguments): number | undefined {
	const field = { label: t("list.start-at"), ...START_RANGE, problem: "problem.range" } as const;
	const start = optionalNumberFrom(args, "startAt", field);
	if (start === undefined || Number.isInteger(start)) return start;
	throw new Error(t("problem.whole-number", { name: field.label }));
}

/** The character's code point that an argument holds. Throws when it holds anything else. */
function characterArgument(args: Arguments): string | undefined {
	const code = optionalText(args, "character");
	if (code === undefined || codedCharacter(code) !== undefined) return code;
	throw new Error(t("problem.character"));
}

/** The dialog's settings that a command's arguments hold. Throws when one is not among those it takes. */
function typedSettings(args: Arguments): ListSettings {
	const size = { label: t("list.size"), ...SIZE_RANGE, problem: "problem.range" } as const;
	const character = characterArgument(args);
	const colour = optionalText(args, "colour");
	// Throws for a colour that does not exist.
	colourFor(colour);
	if (args.font !== undefined && character === undefined) {
		throw new Error(t("problem.bullet-font"));
	}
	return {
		style: choice(args, "style", { choices: STYLE_NAMES, usual: undefined }),
		size: optionalNumberFrom(args, "size", size),
		colour,
		startAt: startArgument(args),
		character,
		font: args.font === undefined ? undefined : fontArgument(args),
	};
}

/** Whether two bullets or numbers look the same, whichever way their files write them. */
function isSameMark(style: ListStyle, { mark, font }: DrawnBullet): boolean {
	if (mark?.name !== style.mark.name) return false;
	return mark.name === "a:buAutoNum"
		? mark.attributes.type === style.mark.attributes.type
		: symbolText(mark.attributes.char ?? "", font) === style.sample;
}

/** The style of the galleries that a bullet or number is, or empty for another one. */
function styleOf(bullet: DrawnBullet): ListStyleName | "" {
	if (listKind(bullet) === "none") return "None";
	return STYLE_NAMES.find((name) => isSameMark(STYLES[name], bullet)) ?? "";
}

/** A bullet's size in percent of text of `textSize` points, as far as the dialog takes it. */
function sizeOf({ size: { unit, value } }: DrawnBullet, textSize: number): number {
	const percent = unit === "percent" ? value : (value / textSize) * FULL_SIZE;
	return Math.round(Math.min(SIZE_RANGE.most, Math.max(SIZE_RANGE.least, percent)));
}

/** What the dialog shows of one bullet or number before text of `textSize` points. */
function listSettings(bullet: DrawnBullet, textSize: number): ShownList {
	const style = styleOf(bullet);
	const char = style === "" ? bullet.mark?.attributes.char : undefined;
	return {
		style,
		size: sizeOf(bullet, textSize),
		colour: bullet.colour === null ? AUTOMATIC : nameOfColour(bullet.colour),
		startAt: startOf(bullet),
		character: char ? characterCode(char) : "",
		font: char ? (bullet.font ?? "") : "",
	};
}

/** What the Bullets and Numbering dialog shows once `typed` is typed into it. */
export function shownList(typed: ListSettings = {}): ShownList {
	const each = paragraphsNow().map(({ bullet, end }) => listSettings(bullet, end.size));
	const isChosen = typed.style !== undefined || typed.character !== undefined;
	const own = {
		style: commonValue(each.map((list) => list.style)) ?? "",
		character: commonValue(each.map((list) => list.character)) ?? "",
		font: commonValue(each.map((list) => list.font)) ?? "",
	};
	const chosen = {
		style: typed.character === undefined ? (typed.style ?? "") : "",
		character: typed.character ?? "",
		font: typed.font ?? "",
	} as const;
	return {
		...(isChosen ? chosen : own),
		size: typed.size ?? commonValue(each.map((list) => list.size)) ?? null,
		colour: typed.colour ?? commonValue(each.map((list) => list.colour)) ?? "",
		startAt: typed.startAt ?? commonValue(each.map((list) => list.startAt)) ?? null,
	};
}

/** The settings of the list that the first paragraph's placeholder gives it, which Reset puts back. */
export function placeholderList(): ListSettings {
	const [paragraph] = paragraphsNow();
	if (paragraph === undefined) return {};
	const { level, end } = paragraph;
	const { style, character, font, size, colour, startAt } = listSettings(
		paragraph.levelLayout(level).bullet,
		end.size,
	);
	const mark =
		character === "" ? { style: style || undefined } : { character, font: font || undefined };
	return { ...mark, size: size ?? undefined, colour, startAt: startAt ?? undefined };
}

/** The one picture that the argument files holds, with its kind. Throws when there is none that can be a bullet. */
function pictureArgument({ files }: Arguments): { file: HeadlessFile; type: PictureType } {
	const [file] = Array.isArray(files) ? (files as readonly Partial<HeadlessFile>[]) : [];
	const { name, bytes } = file ?? {};
	if (typeof name !== "string" || !(bytes instanceof Uint8Array)) {
		throw new Error(t("problem.no-picture"));
	}
	const type = pictureType(bytes);
	if (type === undefined) throw new Error(t("problem.picture-bullet", { file: name }));
	return { file: { name, bytes }, type };
}

/** The a:buBlip showing the image that the slide has a relationship `id` to. An SVG is named as one too, for the readers that draw them. */
function pictureMark(id: string, { extension }: PictureType): XmlElement {
	const embedded = { "xmlns:r": RELATIONSHIPS, "r:embed": id };
	const svg = element("a:extLst", {}, [
		element("a:ext", { uri: SVG_EXTENSION }, [
			element("asvg:svgBlip", { "xmlns:asvg": SVG_NAMESPACE, ...embedded }),
		]),
	]);
	return element("a:buBlip", {}, [element("a:blip", embedded, extension === ".svg" ? [svg] : [])]);
}

/** Adds a picture to the presentation for the slide at `slide`, with the id of the slide's relationship to it. */
function addPicture(
	pack: OfficePackage,
	slide: string,
	{ file, type }: ReturnType<typeof pictureArgument>,
): { pack: OfficePackage; id: string } {
	const path = freePartPath(pack, "ppt/media/image", type.extension);
	const added = withContentType(withPart(pack, path, file.bytes), path, type.mediaType);
	return relateParts(added, slide, "image", path);
}

function usePicture(args: Arguments): void {
	const picture = pictureArgument(args);
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const added = addPicture(pack, slide.path, picture);
	const mark = pictureMark(added.id, picture.type);
	formatParagraphs(
		(properties, paragraph) => withListMark(properties, paragraph, mark),
		added.pack,
	);
}

/** A command that gives the paragraphs one of `names`, or as a button does: `usual`, or None when they all have a list of its kind. */
function styleCommand<Name extends ListStyleName>(
	kind: "bullet" | "number",
	names: readonly (Name | "None")[],
	usual: Name,
): Command {
	return onParagraphs((args) => {
		const style = choice(args, "style", { choices: names, usual: undefined });
		applySettings({ style: style ?? (isListed(kind) ? "None" : usual) });
	});
}

/** The buttons of the Paragraph toolbar that read as pressed for the paragraphs' lists. */
export function pressedLists(): string[] {
	return [
		...(isListed("bullet") ? [t("format.bullets")] : []),
		...(isListed("number") ? [t("format.numbering")] : []),
	];
}

/** The Bullets and Numbering dialog, which any part of the interface may open. */
export const bulletsDialog = commandDialog();

/** Asks for a picture and makes it the paragraphs' bullet, which closes the dialog. */
export async function choosePicture(openware: Openware, session: Session): Promise<void> {
	const [file] = await openware.files.open({ accept: PICTURES }).catch(() => []);
	if (file === undefined) return;
	const files = [{ name: file.name, bytes: new Uint8Array(file.data) }];
	await bulletsDialog.run(session, "paragraph.picture-bullet", { files });
}

export const commands: Commands = {
	"paragraph.bullets": styleCommand("bullet", BULLET_NAMES, "Filled Round Bullets"),
	"paragraph.numbering": styleCommand("number", NUMBERING_NAMES, "1. 2. 3."),
	"paragraph.increase-level": { run: () => stepLevel(1), disabled: () => !canStepLevel(1) },
	"paragraph.decrease-level": { run: () => stepLevel(-1), disabled: () => !canStepLevel(-1) },
	"paragraph.picture-bullet": onParagraphs(usePicture),
	"format.bullets-numbering": {
		...onParagraphs((args) => applySettings(typedSettings(args))),
		dialog: (typed) => ({ ...shownList(typedSettings(typed)) }),
	},
};
