import type { Drawing } from "./drawing.ts";
import type { OpenDocument } from "./open-document.ts";
import { numberAttribute } from "./xml.ts";

/** The largest number a file may know a drawing by, and the largest place it may have among the others. */
const MOST = 2 ** 31 - 1;

function withInside(drawing: Drawing): Drawing[] {
	return [drawing, ...drawing.children.flatMap(withInside)];
}

/** One more than the largest of some numbers, as far as files can hold it. */
function next(numbers: readonly number[]): number {
	return Math.min(MOST, numbers.reduce((most, each) => Math.max(most, each), 0) + 1);
}

/** The name, the id and the place in front of the others that an object added to a document gets. */
export function newObject({ drawings }: OpenDocument, kind: string) {
	const all = drawings.flatMap(({ drawing }) => withInside(drawing));
	const numbers = all.map(({ name }) => Number(/ (\d{1,9})$/.exec(name)?.[1] ?? 0));
	return {
		name: `${kind} ${next(numbers)}`,
		id: next(all.map(({ names }) => numberAttribute(names, "id", 0))),
		order: next(all.map(({ order }) => order)),
	};
}
