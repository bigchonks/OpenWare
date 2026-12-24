import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, optionalFlag, optionalText } from "../../model/arguments.ts";
import { BULLET_LIBRARY, FILLED_ROUND } from "../../model/bullet-library.ts";
import {
	type BulletParts,
	bulletElements,
	bulletKey,
	bulletLevels,
	levelFormat,
	libraryFormat,
	libraryParts,
	usedBullets,
} from "../../model/bullets.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { currentDocument } from "../../model/document.ts";
import { LEAST_SIZE, MOST_SIZE } from "../../model/font-sizes.ts";
import { faceFor } from "../../model/fonts.ts";
import {
	applyListFormat,
	type ListFormat,
	levelOf,
	removeLists,
} from "../../model/format-lists.ts";
import { hasNoParagraph, selectedParagraphs } from "../../model/format-paragraphs.ts";
import { imageUrl } from "../../model/image-url.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { bulletLabel, type ListLevel } from "../../model/numbering.ts";
import { addPictureBullet } from "../../model/picture-bullet.ts";
import { PICTURE_FILES, type PictureInfo, readPicture } from "../../model/picture-file.ts";
import { withProperty } from "../../model/properties.ts";
import { currentLayout } from "../../model/state.ts";
import { colourElement } from "../../model/text-colour.ts";
import { switchElement, withFont, withSize } from "../../model/text-properties.ts";
import { element, findChild, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

const BULLETS = "paragraph.bullets";
const DEFINE = "list.define-bullet";
const NONE = "None";
const LONGEST_FONT_NAME = 255;
/** The size the preview draws a bullet at beside no text, in points. */
const USUAL_SIZE = 12;

export const ALIGNMENTS = ["Left", "Centred", "Right"] as const;

export type BulletAlignment = (typeof ALIGNMENTS)[number];

/** What files write for each alignment of a bullet. */
const WRITTEN_ALIGNMENTS: Readonly<Record<BulletAlignment, string>> = {
	Left: "left",
	Centred: "center",
	Right: "right",
};

/** The style of the bullet chosen last, which the Bullets button gives. */
const [lastStyle, setLastStyle] = createSignal<string>(FILLED_ROUND.name);

/** Starts a session with the bullet chosen before it forgotten. */
export function startBulletChoices(): void {
	setLastStyle(FILLED_ROUND.name);
}

/** The level that a bullet of the document is on: one that its text uses, or else one that a list only has ready. */
function documentBullet(style: string): ListLevel | undefined {
	const document = currentDocument();
	const levels = [...usedBullets(document), ...document.looks.lists.levels()];
	return levels.find((level) => bulletKey(level) === style || bulletLabel(level) === style);
}

/** The format a bullet style stands for, or undefined when neither the library nor the document has it. */
function formatNamed(style: string): ListFormat | undefined {
	const bullet = BULLET_LIBRARY.find(({ name }) => name === style);
	if (bullet !== undefined) return libraryFormat(bullet);
	const level = documentBullet(style);
	return level && levelFormat(level);
}

function selectedLevels(): (ListLevel | undefined)[] {
	const document = currentDocument();
	return selectedParagraphs().map((block) => levelOf(document, block));
}

/** The bullet that all the selected paragraphs have, by its key, or undefined when they differ or one has none. */
function commonBullet(): string | undefined {
	const [first, ...others] = selectedLevels().map((level) => level && bulletKey(level));
	return others.every((each) => each === first) ? first : undefined;
}

/** Whether all the selected paragraphs have a bullet. */
function areBulleted(): boolean {
	const levels = selectedLevels();
	const isBullet = (level: ListLevel | undefined) =>
		level !== undefined && bulletKey(level) !== undefined;
	return levels.length > 0 && levels.every(isBullet);
}

function giveBullets(style: string): void {
	const command = { name: t("bullets.bullets"), repeat: () => giveBullets(style) };
	if (style === NONE) {
		removeLists(command);
		return;
	}
	const format = formatNamed(style);
	if (format !== undefined) applyListFormat(command, currentDocument().pack, format);
}

/** The style the button gives: the last one chosen, unless that was a bullet of another document. */
function buttonStyle(): string {
	if (areBulleted()) return NONE;
	return formatNamed(lastStyle()) === undefined ? FILLED_ROUND.name : lastStyle();
}

const bullets: Command = {
	run(args) {
		const style = optionalText(args, "style") ?? buttonStyle();
		if (style !== NONE && formatNamed(style) === undefined) {
			const choices = [NONE, ...BULLET_LIBRARY.map(({ name }) => name)].join(", ");
			throw new Error(t("problem.choice", { name: "style", choices }));
		}
		giveBullets(style);
		if (style !== NONE) setLastStyle(style);
	},
	disabled: hasNoParagraph,
	pressed: () => (areBulleted() ? t("bullets.bullets") : undefined),
};

/** What Font sets for a bullet alone; what is left out follows the text. */
export interface BulletFormat {
	readonly colour?: string | undefined;
	readonly size?: number | undefined;
	readonly bold?: boolean | undefined;
	readonly italic?: boolean | undefined;
}

type Picture = PictureInfo & { readonly bytes: Uint8Array };

/** What Define New Bullet sets, read from the command's arguments. */
interface BulletSettings {
	readonly character: string | undefined;
	readonly font: string | undefined;
	readonly picture: Picture | undefined;
	readonly format: BulletFormat;
	readonly alignment: BulletAlignment;
}

function characterArgument(args: Arguments): string | undefined {
	const character = optionalText(args, "character");
	if (character === undefined || /^[^\p{C}\p{Z}\uFFFC]$/u.test(character)) return character;
	// Symbol fonts keep their characters among those for private use.
	if (/^\p{Co}$/u.test(character)) return character;
	throw new Error(t("problem.one-character", { name: "character" }));
}

function fontArgument(args: Arguments): string | undefined {
	const font = optionalText(args, "font")?.trim();
	if (font === undefined) return undefined;
	const isName = font !== "" && font.length <= LONGEST_FONT_NAME && !/\p{C}/u.test(font);
	if (!isName) throw new Error(t("problem.font"));
	return font;
}

function sizeArgument({ size }: Arguments): number | undefined {
	if (size === undefined) return undefined;
	if (typeof size === "number" && size >= LEAST_SIZE && size <= MOST_SIZE) {
		return Math.round(size * 2) / 2;
	}
	throw new Error(t("problem.number-between", { least: LEAST_SIZE, most: MOST_SIZE }));
}

function formatArgument({ format = {} }: Arguments): BulletFormat {
	if (typeof format !== "object" || format === null || Array.isArray(format)) {
		throw new Error(t("problem.object", { name: "format" }));
	}
	const given: Arguments = { ...format };
	const colour = optionalText(given, "colour");
	const { theme } = currentDocument().looks;
	if (colour !== undefined && colourElement(colour, theme) === undefined) {
		throw new Error(t("problem.colour", { colour }));
	}
	return {
		colour,
		size: sizeArgument(given),
		bold: optionalFlag(given, "bold"),
		italic: optionalFlag(given, "italic"),
	};
}

function isFile(file: unknown): file is HeadlessFile {
	if (typeof file !== "object" || file === null) return false;
	const { name, bytes }: Partial<Record<string, unknown>> = { ...file };
	return typeof name === "string" && bytes instanceof Uint8Array;
}

function pictureArgument({ files = [] }: Arguments): Picture | undefined {
	const given: readonly unknown[] | undefined = Array.isArray(files) ? files : undefined;
	if (!given?.every(isFile)) throw new Error(t("problem.files", { name: "files" }));
	const [file] = given;
	if (file === undefined) return undefined;
	const info = readPicture(file.bytes);
	if (info === undefined) throw new Error(t("problem.not-picture", { file: file.name }));
	return { ...info, bytes: file.bytes };
}

function bulletSettings(args: Arguments): BulletSettings {
	return {
		character: characterArgument(args),
		font: fontArgument(args),
		picture: pictureArgument(args),
		format: formatArgument(args),
		alignment: choice(args, "alignment", { choices: ALIGNMENTS, usual: "Left" }),
	};
}

/** The bullet of the first selected paragraph, unless it has none or a picture. */
function currentBullet(): ListLevel | undefined {
	const [level] = selectedLevels();
	return level?.format === "bullet" && level.picture === undefined ? level : undefined;
}

const PLAIN = element("w:rPr");

/** The character that settings give a bullet and its look before Font changes it: the current one's where they give none. */
function characterParts({ character, font }: BulletSettings): Pick<BulletParts, "text" | "look"> {
	const known = currentBullet();
	const current =
		known === undefined
			? libraryParts(FILLED_ROUND)
			: { text: known.text, look: findChild(known.element, "w:rPr") ?? PLAIN };
	const { text, look } = character === undefined ? current : { text: character, look: PLAIN };
	return { text, look: font === undefined ? look : withFont({ own: look }, font) };
}

/** A bullet's character properties with what Font sets for it. */
function withFormat(look: XmlElement, { colour, size, bold, italic }: BulletFormat): XmlElement {
	const { theme } = currentDocument().looks;
	const coloured = colour === undefined ? undefined : colourElement(colour, theme);
	const switched = (names: readonly string[], on: boolean | undefined) =>
		on === undefined ? [] : names.map((name) => switchElement(name, on));
	const set = [
		...switched(["w:b", "w:bCs"], bold),
		...switched(["w:i", "w:iCs"], italic),
		...(coloured === undefined ? [] : [coloured]),
	].reduce(withProperty, look);
	return size === undefined ? set : withSize({ own: set }, size);
}

/** Gives the paragraphs a bullet of the user's own, and notes it as the last one chosen. */
function defineBullet(settings: BulletSettings): void {
	const { pack, main } = currentDocument();
	const { picture, format, alignment } = settings;
	// A program that does not draw the picture shows the round bullet written with it.
	const { text, look } =
		picture === undefined ? characterParts(settings) : libraryParts(FILLED_ROUND);
	const added = picture && addPictureBullet(pack, main, picture);
	const label = bulletElements({
		text,
		look: withFormat(look, format),
		align: WRITTEN_ALIGNMENTS[alignment],
		picture: added?.id,
	});
	const command = { name: t("bullets.define"), repeat: () => defineBullet(settings) };
	const isIn = () => false;
	applyListFormat(command, added?.pack ?? pack, { label, levels: bulletLevels(label), isIn });
	setLastStyle(commonBullet() ?? FILLED_ROUND.name);
}

/** What the Define New Bullet dialog shows for settings: the current bullet's where they give none. */
export function shownBullet(args: Arguments) {
	const { character, font, alignment, format } = bulletSettings(args);
	const known = character === undefined ? currentBullet() : undefined;
	const usual = known && bulletLabel(known);
	return {
		character: character ?? usual ?? FILLED_ROUND.label,
		font: font ?? "",
		alignment,
		format,
	};
}

const define: Command = {
	run: (args) => defineBullet(bulletSettings(args)),
	disabled: hasNoParagraph,
	dialog: (typed) => shownBullet(typed),
};

export const commands: Commands = { [BULLETS]: bullets, [DEFINE]: define };

/** Whether the Define New Bullet dialog is open. */
const [definingBullet, setDefiningBullet] = createSignal(false);

export { definingBullet };

/** Closes the Define New Bullet dialog. */
export function closeDefineBullet(): void {
	setDefiningBullet(false);
}

/** Makes the bullet that the dialog asks for, which stays open on a problem. */
export async function acceptBullet(session: HeadlessSession, settings: Arguments): Promise<void> {
	try {
		await session.run(DEFINE, settings);
		closeDefineBullet();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

/** The longest side of a picture bullet drawn from an SVG picture, in pixels. */
const DRAWN_SIZE = 512;

/** An SVG picture drawn as a PNG one, as the files of word processors hold no other kind of bullet. */
async function drawnPicture(
	bytes: Uint8Array,
	{ width, height }: PictureInfo,
): Promise<Uint8Array> {
	const scale = DRAWN_SIZE / Math.max(width, height);
	const image = new Image();
	const url = URL.createObjectURL(new Blob([bytes.slice()], { type: "image/svg+xml" }));
	try {
		image.src = url;
		await image.decode();
		const canvas = document.createElement("canvas");
		canvas.width = Math.max(1, Math.round(width * scale));
		canvas.height = Math.max(1, Math.round(height * scale));
		canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
		const drawn = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
		return drawn === null ? bytes : new Uint8Array(await drawn.arrayBuffer());
	} finally {
		URL.revokeObjectURL(url);
	}
}

/** Asks Openware for a picture. Resolves with undefined when the user chooses none. */
export async function choosePicture(openware: Openware): Promise<HeadlessFile | undefined> {
	const [file] = await openware.files.open({ accept: PICTURE_FILES }).catch(() => []);
	if (file === undefined) return undefined;
	const bytes = new Uint8Array(file.data);
	const info = readPicture(bytes);
	if (info?.extension !== "svg") return { name: file.name, bytes };
	const drawn = await drawnPicture(bytes, info).catch(() => bytes);
	return { name: file.name, bytes: drawn };
}

/** What the preview draws a bullet on and in: the document's paper, and the look of the text it is beside. */
export function previewPaper() {
	const { looks } = currentDocument();
	const [block] = selectedParagraphs();
	const mark = block && looks.paragraph(block).mark;
	const { family } = faceFor({ font: mark?.font ?? "", bold: false, italic: false });
	return {
		background: currentLayout().pages[0]?.paper.background,
		font: family,
		size: mark?.size ?? USUAL_SIZE,
		colour: mark?.colour.hex ?? colourOf("Automatic"),
	};
}

/** The colour that a name of the bullet's font stands for, as #RRGGBB. */
export function colourOf(name: string): string {
	const value = colourElement(name, currentDocument().looks.theme)?.attributes["w:val"];
	return value === undefined || value === "auto" ? "#000000" : `#${value}`;
}

/** What a bullet of the document is called, by its character. */
function bulletName(level: ListLevel): string {
	if (level.picture !== undefined) return t("bullets.picture-bullet");
	return t("bullets.document-bullet", { character: bulletLabel(level) ?? "" });
}

/** The items of the Bullets menu: the library, the document's own bullets and Define New Bullet. */
function bulletItems(session: HeadlessSession, state: CommandState): MenuAction[] {
	const common = commonBullet();
	const hasNone = selectedLevels().every((level) => level === undefined);
	const item = (style: string, label: string): MenuAction => ({
		label,
		disabled: state.disabled.includes(BULLETS),
		isChoice: true,
		run: () => void runCommand(session, BULLETS, { style }),
	});
	const library = BULLET_LIBRARY.map(({ name, label }) => ({
		...item(name, t(`bullets.${name}`)),
		checked: common === label,
		sample: { text: label },
	}));
	const used = usedBullets(currentDocument()).map((level) => ({
		...item(bulletKey(level) ?? "", bulletName(level)),
		checked: common === bulletKey(level),
		sample: { text: bulletLabel(level) ?? "", image: imageUrl(level.picture?.image ?? "") },
	}));
	return [
		{
			label: t("bullets.library"),
			group: [{ ...item(NONE, t("bullets.none")), checked: hasNone }, ...library],
		},
		...(used.length === 0 ? [] : [{ label: t("bullets.document"), group: used }]),
		{
			label: t("bullets.define"),
			disabled: state.disabled.includes(DEFINE),
			run: () => setDefiningBullet(true),
		},
	];
}

/** The Bullets button, and the submenu of the Format menu that its arrow opens too, as the session's state has them now. */
export function bulletActions(session: HeadlessSession, state: CommandState) {
	const { toggle } = commandActions(session, state);
	return {
		button: toggle(BULLETS, t("bullets.bullets")),
		menu: {
			label: t("bullets.bullets"),
			get submenu() {
				return bulletItems(session, state);
			},
		},
	};
}
