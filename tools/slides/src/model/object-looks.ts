import { idOf } from "./copy-objects.ts";
import { type Look, lookWith, type PlayedEffect } from "./effect-look.ts";
import type { Effect } from "./effects.ts";
import type { DrawnObject } from "./objects.ts";

/** How the effects of a slide draw one of its objects at a moment. */
export interface ObjectLooks {
	/** The object with its text. */
	readonly object: Look;
	/** The object without its text, on top of that. */
	readonly shape: Look;
	/** Each paragraph of its text, on top of that. */
	readonly paragraphs: readonly Look[];
}

/** Tells how an object is drawn at a moment. */
export type LooksOf = (object: DrawnObject) => ObjectLooks;

/** Whether an effect is on the paragraph at an index of its object. */
function isOnParagraph({ paragraphs }: Effect, index: number): boolean {
	return paragraphs !== null && paragraphs.first <= index && index <= paragraphs.last;
}

/** How an object is drawn while effects play, those of other objects among them, on a slide of a size in points. */
export function objectLooks(
	object: DrawnObject,
	played: readonly PlayedEffect[],
	slide: { readonly width: number; readonly height: number },
): ObjectLooks {
	const id = idOf(object);
	const own = played.filter(({ effect }) => effect.target === id);
	const lookOf = (isIn: (effect: Effect) => boolean) =>
		lookWith(
			own.filter(({ effect }) => isIn(effect)),
			{ object, slide },
		);
	return {
		object: lookOf(({ paragraphs, isBehindText }) => paragraphs === null && !isBehindText),
		shape: lookOf(({ isBehindText }) => isBehindText),
		paragraphs: (object.text?.paragraphs ?? []).map((_, index) =>
			lookOf((effect) => isOnParagraph(effect, index)),
		),
	};
}
