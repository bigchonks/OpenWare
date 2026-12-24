import {
	booleanAttribute,
	childElements,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

/** The paragraphs of an object's text that an effect is on, counted from 0. */
interface ParagraphRange {
	readonly first: number;
	readonly last: number;
}

/** An effect of a slide's animation, as its p:timing holds it. */
export interface Effect {
	/** The id of the object it is on. */
	readonly target: string;
	/** The paragraphs it is on, or null when it is on the whole object. */
	readonly paragraphs: ParagraphRange | null;
	/** Its class as presetClass names it, such as entr or exit. */
	readonly kind: string;
	/** Whether the object fades in or out by it, rather than at once. */
	readonly fades: boolean;
	/** Whether it starts with a click, with the effect before it or after that one ends. */
	readonly start: "click" | "with" | "after";
	/** How long it waits after its start, and how long it lasts, in seconds. */
	readonly delay: number;
	readonly duration: number;
	/** The id of the object whose click starts it, or null while it plays in the slide's click steps. */
	readonly trigger: string | null;
}

const STARTS: Readonly<Record<string, Effect["start"]>> = {
	withEffect: "with",
	afterEffect: "after",
};

/** The elements named `name` anywhere inside `parent`, in the file's order. */
function elementsInside(parent: XmlElement | undefined, name: string): XmlElement[] {
	return childElements(parent).flatMap((child) => [
		...(child.name === name ? [child] : []),
		...elementsInside(child, name),
	]);
}

/** A time that a file gives in milliseconds, in seconds: 0 for one without an end, or none at all. */
function secondsOf(parent: XmlElement | undefined, name: string): number {
	return Math.max(0, numberAttribute(parent, name, 0)) / 1000;
}

/** How long a time node waits after its start. */
function delayOf(node: XmlElement | undefined): number {
	return secondsOf(findChild(node, "p:stCondLst/p:cond"), "delay");
}

/** How long the behaviours of an effect last together. Those that set a value at once take no time. */
function durationOf(node: XmlElement): number {
	const behaviours = elementsInside(node, "p:childTnLst")
		.flatMap(childElements)
		.filter(({ name }) => name !== "p:set");
	const ends = behaviours.map((behaviour) => {
		const time = findChild(behaviour, "p:cBhvr/p:cTn");
		return delayOf(time) + secondsOf(time, "dur");
	});
	return Math.max(0, ...ends);
}

function paragraphsOf(target: XmlElement | undefined): ParagraphRange | null {
	const range = findChild(target, "p:txEl/p:pRg");
	if (range === undefined) return null;
	return { first: numberAttribute(range, "st", 0), last: numberAttribute(range, "end", 0) };
}

/** Reads the effect whose p:cTn is `node`. */
function readEffect(node: XmlElement, trigger: string | null): Effect {
	const [target] = elementsInside(node, "p:spTgt");
	const filters = elementsInside(node, "p:animEffect").map(({ attributes }) => attributes.filter);
	return {
		target: target?.attributes.spid ?? "",
		paragraphs: paragraphsOf(target),
		kind: node.attributes.presetClass ?? "",
		fades: filters.includes("fade"),
		start: STARTS[node.attributes.nodeType ?? ""] ?? "click",
		delay: delayOf(node),
		duration: durationOf(node),
		trigger,
	};
}

/** The effects of a p:seq: those of the slide's click steps, or those that a click on one object starts. */
function sequenceEffects(sequence: XmlElement): Effect[] {
	const time = findChild(sequence, "p:cTn");
	const clicked = findChild(time, "p:stCondLst/p:cond/p:tgtEl/p:spTgt")?.attributes.spid;
	const trigger = time?.attributes.nodeType === "interactiveSeq" ? (clicked ?? null) : null;
	return elementsInside(time, "p:cTn")
		.filter(({ attributes }) => attributes.presetClass !== undefined)
		.map((node) => readEffect(node, trigger));
}

/** The effects of the slide whose root element is `root`, in the order they play. */
export function effectsOf(root: XmlElement): Effect[] {
	return elementsInside(findChild(root, "p:timing"), "p:seq").flatMap(sequenceEffects);
}

/** Whether a click in the show goes on from the slide whose root element is `root`. */
export function advancesOnClick(root: XmlElement): boolean {
	// A transition newer than Office Open XML comes with an older one for other editors.
	const offered = childElements(findChild(root, "mc:AlternateContent")).flatMap(childElements);
	const transition = [...childElements(root), ...offered].find(
		({ name }) => name === "p:transition",
	);
	return booleanAttribute(transition, "advClick") ?? true;
}
