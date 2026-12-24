import { batch, createSignal } from "solid-js";
import { addObject } from "../../model/add-object.ts";
import { optionalText } from "../../model/arguments.ts";
import {
	type Clipboard,
	clearClipboard,
	clipboard,
	copySelection,
	originOf,
	selectedKind,
} from "../../model/clipboard.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { copyObjects } from "../../model/copy-objects.ts";
import { copyRelated } from "../../model/copy-related.ts";
import { copySlides } from "../../model/copy-slides.ts";
import {
	changePresentation,
	currentMaster,
	currentPosition,
	currentSlide,
	documentPackage,
	presentation,
	setProblem,
} from "../../model/document.ts";
import { type DrawnFrame, pictureElement, textBoxElement } from "../../model/drawn-shape.ts";
import { moveObjects, movingObjects } from "../../model/move-objects.ts";
import { editedText, outermostSelected, selectedObjects } from "../../model/object-selection.ts";
import type { OfficePackage } from "../../model/package.ts";
import { COPY_STEP, pasteObjects } from "../../model/paste-objects.ts";
import { addPicture, type PictureFile, pictureArgument } from "../../model/picture-file.ts";
import { removeSelectedObjects } from "../../model/remove-objects.ts";
import { deleteSelectedSlides, duplicateSelectedSlides } from "../../model/selected-slides.ts";
import { runCommand, type Session } from "../../model/session.ts";
import { galleryShape, shapeObjectName } from "../../model/shape-gallery.ts";
import { textBody, withTextBody } from "../../model/text-body.ts";
import { replaceText, replaceWithParagraphs } from "../../model/text-edit.ts";
import { pasteParagraphs, typeText } from "../../model/type-text.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { pictureSize } from "./logic/picture-size.ts";

/** The kinds of picture that can be pasted, by the extensions of their files. */
const PICTURES = [".png", ".jpeg", ".gif"];

/** The points of a pixel at 96 dots an inch. */
const POINTS_PER_PIXEL = 0.75;

/** How many characters a line of pasted text may have before its text box wraps, and how much of the slide's width such a box takes. */
const LONGEST_LINE = 60;
const WRAPPED_SHARE = 2 / 3;

/** Whether the window lost the focus since something was copied in it. Another app may have copied something else then. */
const [isAway, setIsAway] = createSignal(false);

/** Forgets what was copied, as a new session does. */
export function resetClipboard(): void {
	clearClipboard();
	setIsAway(false);
}

/** Notes that the person left the window, so that only the browser can tell what was copied last. */
export function noteLeaving(): void {
	setIsAway(true);
}

/** A frame of a size, in points, with its middle in the middle of the slide. */
function centredFrame(width: number, height: number): DrawnFrame {
	const slide = presentation()?.size ?? { width: 0, height: 0 };
	const [left, top] = [(slide.width - width) / 2, (slide.height - height) / 2];
	return { left, top, width, height, flipH: false, flipV: false };
}

function openSlide(): { pack: OfficePackage; path: string } {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) throw new Error(t("problem.paste-without-slide"));
	return { pack, path: slide.path };
}

/** Puts a new text box in the middle of the current slide. `fill` gives its p:txBody its text, and `text` is what that reads. The box has no size until it is fitted to the text. */
function addTextBox(
	pack: OfficePackage,
	text: string,
	fill: (body: XmlElement) => XmlElement,
): void {
	const wraps = text.split(/[\n\v]/).some((line) => line.length > LONGEST_LINE);
	const width = wraps ? (presentation()?.size.width ?? 0) * WRAPPED_SHARE : 0;
	const [shape, frame] = [galleryShape("text-box"), centredFrame(width, 0)];
	addObject(
		shapeObjectName("text-box"),
		(identity) => {
			const box = textBoxElement({ identity, shape, frame }, wraps);
			return withTextBody(box, fill(textBody(box)));
		},
		false,
		pack,
	);
}

/** Pastes plain text at the text cursor, or else in a new text box. */
function pastePlainText(text: string): void {
	if (text === "") throw new Error(t("problem.paste"));
	const { pack } = openSlide();
	if (editedText() !== null) {
		typeText(text);
		return;
	}
	const typing = { start: 0, end: 0, typed: text, slideNumber: currentPosition() ?? 0 };
	addTextBox(pack, text, (body) => replaceText(body, typing).body);
}

function pasteCopiedText(copied: Clipboard, paragraphs: readonly XmlElement[]): void {
	const { pack, path } = openSlide();
	const related = copyRelated(pack, path, originOf(copied), paragraphs);
	if (editedText() !== null) {
		pasteParagraphs(related.pack, related.elements);
		return;
	}
	const place = { start: 0, end: 0, slideNumber: currentPosition() ?? 0 };
	addTextBox(
		related.pack,
		copied.text,
		(body) => replaceWithParagraphs(body, place, related.elements).body,
	);
}

/** Pastes copied slides after the current one, in the layouts that its slide master has. */
function pasteSlides(copied: Clipboard, paths: readonly string[]): void {
	const pack = documentPackage();
	if (pack === null) return;
	const layouts = currentMaster()?.layouts ?? [];
	const origin = { ...originOf(copied), layouts };
	const pasted = copySlides(pack, paths, currentPosition() ?? 0, origin);
	changePresentation(pasted.pack, pasted.paths);
}

/** Pastes what Cut or Copy took last. */
function pasteCopied(): void {
	const copied = clipboard();
	if (copied === null) throw new Error(t("problem.paste"));
	const { content } = copied;
	if (content.kind === "slides") pasteSlides(copied, content.paths);
	else if (content.kind === "text") pasteCopiedText(copied, content.paragraphs);
	else {
		openSlide();
		pasteObjects(content.objects, originOf(copied));
	}
}

/** Pastes a picture in the middle of the current slide: at its size at 96 dpi, or as large as fits. */
function pastePicture(picture: PictureFile): void {
	const size = pictureSize(picture.file.bytes, picture.type.extension);
	if (size === undefined) throw new Error(t("problem.paste-picture", { file: picture.file.name }));
	const { pack, path } = openSlide();
	const slide = presentation()?.size ?? size;
	const scale = Math.min(POINTS_PER_PIXEL, slide.width / size.width, slide.height / size.height);
	const added = addPicture(pack, path, picture);
	const [shape, frame] = [
		galleryShape("rectangle"),
		centredFrame(size.width * scale, size.height * scale),
	];
	addObject(
		"Picture",
		(identity) => pictureElement({ identity, shape, frame }, added.id),
		false,
		added.pack,
	);
}

function paste(args: Arguments): void {
	const text = optionalText(args, "text");
	if (args.files !== undefined) {
		pastePicture(pictureArgument(args, "problem.paste-picture", PICTURES));
	} else if (text === undefined) pasteCopied();
	else pastePlainText(text);
}

/** Removes what is selected: text, objects or slides. */
function deleteSelection(): void {
	const removals = {
		text: () => typeText(""),
		objects: removeSelectedObjects,
		slides: deleteSelectedSlides,
	};
	const kind = selectedKind();
	if (kind !== undefined) removals[kind]();
}

function copy(): void {
	copySelection();
	setIsAway(false);
}

function cut(): void {
	copy();
	deleteSelection();
}

/** Copies the selected objects beside themselves, or else the slides selected in the thumbnail pane after them. */
function duplicate(): void {
	if (selectedObjects().length === 0) {
		duplicateSelectedSlides();
		return;
	}
	copyObjects(outermostSelected());
	moveObjects(movingObjects(), () => ({ x: COPY_STEP, y: COPY_STEP }));
}

/** A command that acts on what is selected, and so is disabled while nothing is, or a text cursor alone. */
function onSelection(run: Command["run"]): Command {
	return { run, disabled: () => selectedKind() === undefined };
}

export const commands: Commands = {
	"edit.cut": onSelection(cut),
	"edit.copy": onSelection(copy),
	"edit.paste": { run: paste },
	"edit.duplicate": {
		run: () => batch(duplicate),
		disabled: () => selectedObjects().length === 0 && selectedKind() === undefined,
	},
	"edit.delete": onSelection(deleteSelection),
};

/** Runs Cut or Copy from a menu. The browser does it where it can, as its own command alone puts what was copied on the clipboard that other apps read. */
export function copyFromMenu(session: Session, command: "cut" | "copy"): void {
	const before = clipboard();
	document.execCommand(command);
	if (clipboard() === before) runCommand(session, `edit.${command}`);
}

/** Pastes from a menu, where a frame may not read what another app copied. When there may be such a thing, tells how to paste it. */
export function pasteFromMenu(session: Session): void {
	if (isAway()) setProblem(t("problem.paste"));
	else runCommand(session, "edit.paste");
}
