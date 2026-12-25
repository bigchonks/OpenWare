import type { Drawing } from "./drawing.ts";
import type { OpenDocument } from "./open-document.ts";
import { numberAttribute } from "./xml.ts";

/** The largest number a file may know a drawing by, and the largest place it may have among the others. */
export const MOST_ORDER = 2 ** 31 - 1;

/** A drawing with those inside it. */
export function withInside(drawing: Drawing): Drawing[] {
	return [drawing, ...drawing.children.flatMap(withInside)];
}

/** `ahead` more than the largest of some numbers, as far as files can hold it. */
function next(numbers: readonly number[], ahead: number): number {
	return Math.min(MOST_ORDER, numbers.reduce((most, each) => Math.max(most, each), 0) + ahead);
}

/** The name, the id and the place in front of the others that an object added to a document gets, or with `ahead` the one added after that many less one. */
export function newObject({ drawings }: OpenDocument, kind: string, ahead = 1) {
	const all = drawings.flatMap(({ drawing }) => withInside(drawing));
	const numbers = all.map(({ name }) => Number(/ (\d{1,9})$/.exec(name)?.[1] ?? 0));
	return {
		name: `${kind} ${next(numbers, ahead)}`,
		id: next(
			all.map(({ names }) => numberAttribute(names, "id", 0)),
			ahead,
		),
		order: next(
			all.map(({ order }) => order),
			ahead,
		),
	};
}
