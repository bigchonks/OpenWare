import type { AnimatedObject } from "./animate-objects.ts";
import { idOf } from "./copy-objects.ts";
import type { DrawnObject } from "./objects.ts";

/** The placeholders whose points play one by one unless they are told otherwise. */
const BODIES: ReadonlySet<string | null> = new Set(["body", "obj"]);

/** What animating an object of a slide takes to know of it. */
export function animatedObject(object: DrawnObject): AnimatedObject {
	const { source, fill, line, text, placeholder } = object;
	const paragraphs = (text?.paragraphs ?? []).flatMap(({ runs, level }, index) =>
		runs.length === 0 ? [] : [{ index, isFirst: level === 1 }],
	);
	return {
		id: idOf(object),
		isShape: source.name === "p:sp",
		hasBackground: fill.kind !== "none" || line.kind !== "none",
		paragraphs,
		usualSequence:
			BODIES.has(placeholder) && paragraphs.length > 0 ? "By Paragraph" : "As One Object",
	};
}
