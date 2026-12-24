import { createSignal } from "solid-js";
import { withOwnTransform } from "./change-transforms.ts";
import { type CopiedObject, wrapperOf } from "./copy-objects.ts";
import type { ElementOrigin } from "./copy-related.ts";
import {
	currentPosition,
	currentSlide,
	documentPackage,
	notesSelection,
	presentationNumber,
	selectionPane,
	slides,
} from "./document.ts";
import {
	actedText,
	editedText,
	everyObject,
	groupsAround,
	outermostSelected,
	selectedCells,
	selectedObjects,
	textHolders,
	textObjects,
} from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { type OfficePackage, readPart } from "./package.ts";
import { placeOnSlide } from "./place-on-slide.ts";
import { releasedShape } from "./released-shape.ts";
import { selectedPaths } from "./selected-slides.ts";
import { plainText } from "./text.ts";
import { textBody } from "./text-body.ts";
import { copyParagraphs } from "./text-edit.ts";
import type { Point } from "./turn-point.ts";
import { replaceElement, type XmlElement } from "./xml.ts";

/** What was copied: some of an object's text, objects, or slides by the paths of their parts. */
type Content =
	| { readonly kind: "text"; readonly paragraphs: readonly XmlElement[] }
	| { readonly kind: "objects"; readonly objects: readonly PlacedCopy[] }
	| { readonly kind: "slides"; readonly paths: readonly string[] };

/** A copied object, and where its top-left corner was on the slide. */
export interface PlacedCopy extends CopiedObject {
	readonly corner: Point;
}

/** What Cut or Copy took last, with the presentation it was in as that was then. */
export interface Clipboard {
	readonly pack: OfficePackage;
	/** The path of the slide that text or objects were on. */
	readonly path: string;
	/** Tells the presentation from others opened before or after it. */
	readonly presentation: number;
	/** The plain text of it, for other apps. */
	readonly text: string;
	readonly content: Content;
}

const [clipboard, setClipboard] = createSignal<Clipboard | null>(null);

export { clipboard };

export function clearClipboard(): void {
	setClipboard(null);
}

/** Where what is on the clipboard was copied from. */
export function originOf({ pack, path, presentation }: Clipboard): ElementOrigin {
	return { pack, path, isSame: presentation === presentationNumber() };
}

/** What Cut, Copy and Delete act on: the selected text, else the selected objects, else the slides selected last in the thumbnail pane. Undefined for nothing, or a text cursor alone. */
export function selectedKind(): Content["kind"] | undefined {
	if (selectedCells().length > 0) return "text";
	const text = editedText();
	if (text !== null) return text.start === text.end ? undefined : "text";
	if (selectedObjects().length > 0) return "objects";
	const isOnSlides = selectionPane() === "slides" && notesSelection() === null;
	return isOnSlides && selectedPaths().length > 0 ? "slides" : undefined;
}

/** The text of objects and of those in groups, a line for each paragraph. */
function textOf(objects: readonly DrawnObject[]): string {
	const texts = everyObject(objects)
		.flatMap(textHolders)
		.map(({ text }) => plainText(text));
	return texts.filter((text) => text !== "").join("\n");
}

function copyOfObject(root: XmlElement, object: DrawnObject): PlacedCopy {
	const wrapper = wrapperOf(root, object);
	const released = groupsAround(object.name).reduce(
		(shape, group) => releasedShape(shape, group.source),
		withOwnTransform(object),
	);
	const { left, top } = placeOnSlide(object);
	return {
		object,
		element: replaceElement(wrapper, object.source, released),
		corner: { x: left, y: top },
	};
}

/** The selected text, or that of each selected cell as paragraphs of its own. */
function copiedText(): Pick<Clipboard, "content" | "text"> {
	const slideNumber = currentPosition() ?? 0;
	const range = actedText();
	const texts = textObjects().map(({ source, text }) => {
		const plain = plainText(text);
		const { start, end } = range ?? { start: 0, end: plain.length };
		return {
			paragraphs: copyParagraphs(textBody(source), { start, end, slideNumber }),
			plain: plain.slice(start, end),
		};
	});
	return {
		content: { kind: "text", paragraphs: texts.flatMap(({ paragraphs }) => paragraphs) },
		text: texts.map(({ plain }) => plain).join("\n"),
	};
}

function copiedObjects(root: XmlElement): Pick<Clipboard, "content" | "text"> {
	const objects = outermostSelected();
	return {
		content: { kind: "objects", objects: objects.map((object) => copyOfObject(root, object)) },
		text: textOf(objects),
	};
}

function copiedSlides(): Pick<Clipboard, "content" | "text"> {
	const paths = selectedPaths();
	const copied = slides().filter(({ path }) => paths.includes(path));
	return {
		content: { kind: "slides", paths },
		text: textOf(copied.flatMap(({ objects }) => objects)),
	};
}

/** Puts what is selected on the clipboard. */
export function copySelection(): void {
	const [pack, slide, kind] = [documentPackage(), currentSlide(), selectedKind()];
	if (pack === null || slide === undefined || kind === undefined) return;
	const copies = {
		text: copiedText,
		objects: () => copiedObjects(readPart(pack, slide.path)),
		slides: copiedSlides,
	};
	const presentation = presentationNumber();
	setClipboard({ pack, path: slide.path, presentation, ...copies[kind]() });
}
