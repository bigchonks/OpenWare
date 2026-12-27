import { createSignal } from "solid-js";
import { collapsedSlides } from "./collapsed-slides.ts";
import { currentPosition, currentSlide, type TextSelection } from "./document.ts";
import { paragraphsAt } from "./format-paragraphs.ts";
import { editedObject, editedText } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { outlineTexts } from "./outline-lines.ts";
import { isTitle } from "./placeholder.ts";
import type { DrawnSlide } from "./presentation.ts";
import { type DrawnText, plainText } from "./text.ts";
import { view } from "./view.ts";

/** An object with the text that it holds. */
export type TextObject = DrawnObject & { readonly text: DrawnText };

/** Where the text cursor is in the Outline. */
export interface OutlineCursor {
	readonly slide: DrawnSlide;
	/** The slide's position, from 1. */
	readonly position: number;
	/** The slide's title, or one of the texts below it. */
	readonly object: TextObject;
	readonly isTitle: boolean;
	readonly selection: TextSelection;
	/** The first and last paragraph of the object that hold some of the selection, by index. */
	readonly first: number;
	readonly last: number;
}

/** Whether the text cursor was last put in the slide editor beside the Outline, and not in the Outline. */
const [isBesideOutline, setIsBesideOutline] = createSignal(false);

export { setIsBesideOutline };

/** Whether the text being edited is edited in the Outline. */
export function isInOutline(): boolean {
	return view() === "outline" && !isBesideOutline();
}

/** The title of a slide, or undefined when it has none. */
export function titleOf(objects: readonly DrawnObject[]): TextObject | undefined {
	return objects.find(
		(object): object is TextObject =>
			isTitle({ type: object.placeholder ?? "" }) && object.text !== null,
	);
}

/** The texts that hold what the Outline shows below a slide's title once it is expanded. One without any text shows only while it is edited. */
export function filledTexts({ objects }: Pick<DrawnSlide, "objects">): TextObject[] {
	const edited = editedObject()?.source;
	return outlineTexts(objects).filter(
		({ source, text }) => source === edited || plainText(text) !== "",
	);
}

/** The texts that the Outline shows below a slide's title now. */
export function shownTexts(slide: DrawnSlide): TextObject[] {
	return collapsedSlides().has(slide.path) ? [] : filledTexts(slide);
}

/** Where the text cursor is in the Outline, or undefined while it is not there. */
export function outlineCursor(): OutlineCursor | undefined {
	const [slide, position, selection] = [currentSlide(), currentPosition(), editedText()];
	if (!isInOutline() || slide === undefined || position === null || selection === null) {
		return undefined;
	}
	const [title, source] = [titleOf(slide.objects), editedObject()?.source];
	const object = [title, ...outlineTexts(slide.objects)].find((each) => each?.source === source);
	if (object === undefined) return undefined;
	const indexes = paragraphsAt(object.text.paragraphs, selection).map(([index]) => index);
	return {
		slide,
		position,
		object,
		isTitle: object === title,
		selection,
		first: indexes[0] ?? 0,
		last: indexes.at(-1) ?? 0,
	};
}
