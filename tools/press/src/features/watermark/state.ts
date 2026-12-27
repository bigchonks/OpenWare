import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { FONT_FAMILIES } from "@openware/typesetting";
import { createSignal } from "solid-js";
import { choice, optionalFlag, optionalText, requiredText } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	acceptDialog,
	type CommandState,
	commandActions,
	runCommand,
} from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { filesArgument } from "../../model/file-arguments.ts";
import { loadWantedFonts } from "../../model/fonts.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { numberedSections } from "../../model/numbered-sections.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { naturalSize } from "../../model/original-size.ts";
import { type OfficePackage, relationshipsOf } from "../../model/package.ts";
import { PICTURE_FILES, readPicture } from "../../model/picture-file.ts";
import { measuredText } from "../../model/placed-watermark.ts";
import {
	LONGEST_SIDE,
	MOST_CHARACTERS,
	type WatermarkShape,
	type WatermarkText,
} from "../../model/read-watermark.ts";
import { type ReadyPicture, readyPicture } from "../../model/ready-picture.ts";
import { textWidthOf } from "../../model/sections.ts";
import { colourElement, colourHex } from "../../model/text-colour.ts";
import { view } from "../../model/view.ts";
import {
	type NewWatermark,
	sectionWatermark,
	withoutSectionWatermarks,
	withSectionWatermark,
} from "../../model/watermark-headers.ts";
import { watermarkSample } from "../../model/watermark-sample.ts";
import { t } from "../../text.ts";
import { pictureSize, type Room } from "./logic/picture-size.ts";
import { scaleOf } from "./logic/scale-of.ts";
import { wordsSize } from "./logic/words-size.ts";

const DESIGN = "design.watermark";
const CUSTOM = "design.custom-watermark";
const REMOVE = "design.remove-watermark";

/** The ready-made watermarks by the groups of the gallery. The number after the words tells how they are laid out. */
const DESIGNS = {
	confidential: ["CONFIDENTIAL 1", "CONFIDENTIAL 2", "DO NOT COPY 1", "DO NOT COPY 2"],
	disclaimers: ["DRAFT 1", "DRAFT 2", "SAMPLE 1", "SAMPLE 2"],
	urgent: ["ASAP 1", "ASAP 2", "URGENT 1", "URGENT 2"],
} as const;

const GROUPS = ["confidential", "disclaimers", "urgent"] as const;

type Design = (typeof DESIGNS)[(typeof GROUPS)[number]][number];

const NONE = "No watermark";
const PICTURE = "Picture watermark";
const TEXT = "Text watermark";
export const KINDS = [NONE, PICTURE, TEXT] as const;
export const LAYOUTS = ["Diagonal", "Horizontal"] as const;
export const SCALES = ["Auto", "500%", "200%", "150%", "100%", "50%"] as const;
const SIZES = [
	...["Auto", "36", "40", "44", "48", "54", "60", "66", "72"],
	...["80", "90", "96", "105", "120", "144"],
];

/** How many degrees each layout turns the words. */
const ROTATIONS = { Diagonal: 315, Horizontal: 0 } as const;

/** What the Printed Watermark dialog sets, apart from the picture. */
export interface WatermarkSettings {
	readonly kind: (typeof KINDS)[number];
	readonly scale: (typeof SCALES)[number];
	readonly washout: boolean;
	readonly text: string;
	readonly font: string;
	/** The size in points, or Auto. */
	readonly size: string;
	/** The colour by its name or as #RRGGBB. */
	readonly colour: string;
	readonly semitransparent: boolean;
	readonly layout: (typeof LAYOUTS)[number];
}

const USUAL: WatermarkSettings = {
	kind: NONE,
	scale: "Auto",
	washout: true,
	text: "ASAP",
	font: "Carlito",
	size: "Auto",
	colour: "#000000",
	semitransparent: true,
	layout: "Diagonal",
};

// The watermark that is there

/** The room between the margins of the first section that the selection touches. */
function roomOf(document: OpenDocument): Room {
	const [section] = numberedSections(document);
	if (section === undefined) return { width: 1, height: 1 };
	const { height, textMargins } = section;
	return {
		width: textWidthOf(section),
		height: Math.max(1, height - textMargins.top - textMargins.bottom),
	};
}

/** The watermark of the first section that the selection touches. */
function currentWatermark(document: OpenDocument) {
	const [section] = numberedSections(document);
	return section && sectionWatermark(document, section);
}

/** The picture of the watermark that is there, or undefined without one that Press can read. */
function currentPicture(document: OpenDocument): ReadyPicture | undefined {
	const found = currentWatermark(document);
	if (found?.shape.look.kind !== "picture") return undefined;
	const { relation } = found.shape.look;
	const { pack } = document;
	const path = relationshipsOf(pack, found.part).find(({ id }) => id === relation)?.target;
	const bytes = pack.parts.get(path ?? "");
	const info = bytes instanceof Uint8Array ? readPicture(bytes) : undefined;
	return bytes instanceof Uint8Array && info !== undefined ? { ...info, bytes } : undefined;
}

/** The name of the file of the picture that is there, or "". */
export function currentTitle(): string {
	const look = currentWatermark(currentDocument())?.shape.look;
	return look?.kind === "picture" ? look.title : "";
}

/** What Printed Watermark opens with: the watermark that is there, or none. */
export function openedWatermark(): WatermarkSettings {
	const document = currentDocument();
	const shape = currentWatermark(document)?.shape;
	if (shape === undefined) return USUAL;
	const { look } = shape;
	if (look.kind === "text") {
		const { kind: _, size, ...own } = look;
		return { ...USUAL, ...own, kind: TEXT, size: String(size) };
	}
	const picture = currentPicture(document);
	const natural = picture && naturalSize(picture);
	const scale = natural === undefined ? "Auto" : scaleOf(shape, natural, SCALES);
	return { ...USUAL, kind: PICTURE, scale, washout: look.washout };
}

// The arguments

function colourArgument(args: Arguments, usual: string): string {
	const colour = optionalText(args, "colour") ?? usual;
	const { theme } = currentDocument().looks;
	if (colourElement(colour, theme) === undefined) {
		throw new Error(t("problem.colour", { colour }));
	}
	return colour;
}

/** The size that arguments give, which may be a number too. */
function sizeArgument({ size }: Arguments, usual: string): string {
	const given = typeof size === "number" ? String(size) : size;
	return choice({ size: given }, "size", { choices: [...SIZES, usual], usual });
}

/** The settings that arguments give, those the dialog opens with where they leave one out. */
function watermarkSettings(args: Arguments): WatermarkSettings {
	const opened = openedWatermark();
	return {
		kind: choice(args, "kind", { choices: KINDS, usual: opened.kind }),
		scale: choice(args, "scale", { choices: SCALES, usual: opened.scale }),
		washout: optionalFlag(args, "washout") ?? opened.washout,
		text: optionalText(args, "text") ?? opened.text,
		font: choice(args, "font", { choices: [...FONT_FAMILIES, opened.font], usual: opened.font }),
		size: sizeArgument(args, opened.size),
		colour: colourArgument(args, opened.colour),
		semitransparent: optionalFlag(args, "semitransparent") ?? opened.semitransparent,
		layout: choice(args, "layout", { choices: LAYOUTS, usual: opened.layout }),
	};
}

// Changing the headers

function applyWatermark(pack: OfficePackage, repeat: () => void): void {
	if (pack === currentDocument().pack) return;
	applyEdit({ name: t("watermark.menu"), pack, selection: selection(), repeat });
}

function removeWatermark(): void {
	const document = currentDocument();
	const pack = withoutSectionWatermarks(document, numberedSections(document));
	applyWatermark(pack, removeWatermark);
}

/** Puts the watermark that `make` makes for the room between the margins in the headers of the sections that the selection touches. */
function putWatermark(make: (room: Room) => NewWatermark): void {
	const document = currentDocument();
	const watermark = make(roomOf(document));
	const pack = withSectionWatermark(document, numberedSections(document), watermark);
	applyWatermark(pack, () => putWatermark(make));
}

/** Puts words behind the text, once the font that their size is worked out from is loaded. */
async function putText(look: WatermarkText): Promise<void> {
	// Measuring the words once asks for their font.
	measuredText(look);
	await loadWantedFonts();
	putWatermark((room) => {
		const { width, height } = wordsSize(look, measuredText(look), room);
		return { shape: { look, width, height, rotation: ROTATIONS[look.layout] } };
	});
}

/** The words that the settings give, on one line. Throws where there are none, or too many. */
function wordsOf({ text }: WatermarkSettings): string {
	const words = text.replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]+/gu, " ").trim();
	if (words === "") throw new Error(t("problem.watermark-text"));
	if (words.length <= MOST_CHARACTERS) return words;
	throw new Error(t("problem.watermark-long", { most: MOST_CHARACTERS }));
}

function textLook(settings: WatermarkSettings): WatermarkText {
	const { font, size, colour, semitransparent, layout } = settings;
	return {
		kind: "text",
		text: wordsOf(settings),
		...{ font, semitransparent, layout },
		size: size === "Auto" ? "Auto" : Number(size),
		colour: colourHex(colour, currentDocument().looks.theme),
	};
}

/** Puts a picture behind the text, named `title`. Programs that read VML draw no SVG, so its copy stands for that. */
function putPicture(
	picture: ReadyPicture,
	title: string,
	{ scale, washout }: WatermarkSettings,
): void {
	const { bytes, extension, type, copy } = picture;
	const image = copy === undefined ? { bytes, extension, type } : pngImage(copy);
	putWatermark((room) => {
		const size = pictureSize(naturalSize(picture), { scale, room, longest: LONGEST_SIDE });
		const shape: WatermarkShape = {
			look: { kind: "picture", relation: "", title, washout },
			...{ ...size, rotation: 0 },
		};
		return { shape, image };
	});
}

function pngImage(bytes: Uint8Array) {
	return { bytes, extension: "png", type: "image/png" } as const;
}

/** Puts the chosen picture behind the text, or the one that is there where none is chosen. */
async function choosePicture(args: Arguments, settings: WatermarkSettings): Promise<void> {
	const [file] = filesArgument(args);
	const title = file?.name ?? currentTitle();
	const picture = file === undefined ? currentPicture(currentDocument()) : await readyPicture(file);
	if (picture === undefined) throw new Error(t("problem.watermark-picture"));
	putPicture(picture, title, settings);
}

// The commands

function isDesign(name: string): name is Design {
	return Object.values(DESIGNS)
		.flat()
		.some((design) => design === name);
}

/** The words of a ready-made watermark. */
function designLook(design: Design): WatermarkText {
	const settings = {
		...USUAL,
		text: design.slice(0, -2),
		colour: "#C0C0C0",
		layout: LAYOUTS[design.endsWith("1") ? 0 : 1],
	};
	return textLook(settings);
}

async function putDesign(args: Arguments): Promise<void> {
	const name = requiredText(args, "design");
	if (!isDesign(name)) throw new Error(t("problem.no-watermark", { name }));
	await putText(designLook(name));
}

async function putCustom(args: Arguments): Promise<void> {
	const settings = watermarkSettings(args);
	if (settings.kind === TEXT) await putText(textLook(settings));
	else if (settings.kind === PICTURE) await choosePicture(args, settings);
	else removeWatermark();
}

/** A command that changes headers, which Viewing and Read Mode do not let. */
function changing(run: Command["run"]): Command {
	return { run, disabled: () => isReadOnly() };
}

export const commands: Commands = {
	[DESIGN]: changing(putDesign),
	[CUSTOM]: {
		run: putCustom,
		disabled: () => isReadOnly() || view() === "web-layout",
		dialog: (typed) => ({ ...watermarkSettings(typed) }),
	},
	[REMOVE]: changing(removeWatermark),
};

// The interface

/** Whether the Printed Watermark dialog is open. */
const [isWatermarking, setIsWatermarking] = createSignal(false);

export { isWatermarking };

export function closeWatermark(): void {
	setIsWatermarking(false);
}

/** The sizes that the dialog lists, with one of the document's own that is not among them. */
export function listedSizes({ size }: WatermarkSettings): string[] {
	return SIZES.includes(size) ? SIZES : [...SIZES, size];
}

/** Asks Openware for the picture of a watermark, or undefined where the user chooses none. */
export async function askPicture(openware: Openware): Promise<HeadlessFile | undefined> {
	const accept = [...PICTURE_FILES, ".webp"];
	const [file] = await openware.files.open({ accept }).catch(() => []);
	return file && { name: file.name, bytes: new Uint8Array(file.data) };
}

/** Sets the watermark as the dialog says, then runs `onDone`. On a problem the dialog stays open and shows that. */
export function acceptWatermark(
	session: HeadlessSession,
	settings: WatermarkSettings,
	file: HeadlessFile | undefined,
	onDone: () => void,
): Promise<void> {
	const files = file === undefined ? undefined : [file];
	return acceptDialog(session, CUSTOM, { ...settings, files }, onDone);
}

/** The Watermark item of the Design menu, as the session's state has it now. */
export function watermarkAction(session: HeadlessSession, state: CommandState): MenuAction {
	const { plain } = commandActions(session, state);
	const item = (design: Design): MenuAction => ({
		...plain(DESIGN, t(`watermark.design-${design}`)),
		// Drawn only once the menu is open.
		get picture() {
			return watermarkSample(designLook(design));
		},
		run: () => void runCommand(session, DESIGN, { design }),
	});
	return {
		...plain(DESIGN, t("watermark.menu")),
		submenu: [
			...GROUPS.map((group) => ({
				label: t(`watermark.group-${group}`),
				group: DESIGNS[group].map(item),
			})),
			{ ...plain(CUSTOM, t("watermark.custom")), run: () => void setIsWatermarking(true) },
			plain(REMOVE, t("watermark.remove")),
		],
	};
}
