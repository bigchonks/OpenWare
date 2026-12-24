import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, optionalText } from "../../model/arguments.ts";
import { BULLET_LIBRARY, FILLED_ROUND } from "../../model/bullet-library.ts";
import {
	type BulletParts,
	bulletElements,
	bulletFormat,
	bulletKey,
	levelFormat,
	libraryFormat,
	libraryParts,
} from "../../model/bullets.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { currentDocument } from "../../model/document.ts";
import { applyListFormat } from "../../model/format-lists.ts";
import { hasNoParagraph } from "../../model/format-paragraphs.ts";
import { imageUrl } from "../../model/image-url.ts";
import {
	ALIGNMENTS,
	fontName,
	type LabelAlignment,
	type LabelFormat,
	labelFormat,
	WRITTEN_ALIGNMENTS,
	withLabelFormat,
} from "../../model/label-format.ts";
import { ListChoices, NO_LIST } from "../../model/list-choices.ts";
import { commonKey, selectedLevels, usedLevels } from "../../model/list-levels.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { bulletLabel, type ListLevel } from "../../model/numbering.ts";
import { addPictureBullet } from "../../model/picture-bullet.ts";
import { PICTURE_FILES, type PictureInfo, readPicture } from "../../model/picture-file.ts";
import { element, findChild } from "../../model/xml.ts";
import { t } from "../../text.ts";

const BULLETS = "paragraph.bullets";
const DEFINE = "list.define-bullet";
const choices = new ListChoices({
	name: () => t("bullets.bullets"),
	library: new Map(BULLET_LIBRARY.map((bullet) => [bullet.name, libraryFormat(bullet)])),
	isKind: (level) => bulletKey(level) !== undefined,
	keyOf: bulletKey,
	nameOf: bulletLabel,
	formatOf: levelFormat,
});

/** Starts a session with the bullet chosen before it forgotten. */
export function startBulletChoices(): void {
	choices.start();
}

type Picture = PictureInfo & { readonly bytes: Uint8Array };

/** What Define New Bullet sets, read from the command's arguments. */
interface BulletSettings {
	readonly character: string | undefined;
	readonly font: string | undefined;
	readonly picture: Picture | undefined;
	readonly format: LabelFormat;
	readonly alignment: LabelAlignment;
}

function characterArgument(args: Arguments): string | undefined {
	const character = optionalText(args, "character");
	if (character === undefined || /^[^\p{C}\p{Z}\uFFFC]$/u.test(character)) return character;
	// Symbol fonts keep their characters among those for private use.
	if (/^\p{Co}$/u.test(character)) return character;
	throw new Error(t("problem.one-character", { name: "character" }));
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
		font: fontName(args),
		picture: pictureArgument(args),
		format: labelFormat(args, "format"),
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
	return { text, look: withLabelFormat(look, { font }) };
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
		look: withLabelFormat(look, format),
		align: WRITTEN_ALIGNMENTS[alignment],
		picture: added?.id,
	});
	const command = { name: t("bullets.define"), repeat: () => defineBullet(settings) };
	const isIn = () => false;
	applyListFormat(command, added?.pack ?? pack, bulletFormat(label, isIn));
	choices.noteChosen();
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

export const commands: Commands = { [BULLETS]: choices.command(), [DEFINE]: define };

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

/** What a bullet of the document is called, by its character. */
function bulletName(level: ListLevel): string {
	if (level.picture !== undefined) return t("bullets.picture-bullet");
	return t("bullets.document-bullet", { character: bulletLabel(level) ?? "" });
}

/** The items of the Bullets menu: the library, the document's own bullets and Define New Bullet. */
function bulletItems(session: HeadlessSession, state: CommandState): MenuAction[] {
	const common = commonKey(bulletKey);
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
	const used = usedLevels(bulletKey).map((level) => ({
		...item(bulletKey(level) ?? "", bulletName(level)),
		checked: common === bulletKey(level),
		sample: { text: bulletLabel(level) ?? "", image: imageUrl(level.picture?.image ?? "") },
	}));
	return [
		{
			label: t("bullets.library"),
			group: [{ ...item(NO_LIST, t("bullets.none")), checked: hasNone }, ...library],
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
