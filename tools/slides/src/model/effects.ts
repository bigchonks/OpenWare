import { type Behaviour, delayOf, endOf, readBehaviours } from "./effect-behaviours.ts";
import {
	childrenNamed,
	elementsNamed,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

/** The paragraphs of an object's text that an effect is on, counted from 0. */
interface ParagraphRange {
	readonly first: number;
	readonly last: number;
}

/** How the text of an object plays, by the names that Effect Options gives. */
export const TEXT_SEQUENCES = ["As One Object", "All at Once", "By Paragraph"] as const;

export type TextSequence = (typeof TEXT_SEQUENCES)[number];

/** An effect of a slide's animation, as its p:timing holds it. */
export interface Effect {
	/** The id of the object it is on. */
	readonly target: string;
	/** The paragraphs it is on, or null when it is on the whole object, or on all of it but its text. */
	readonly paragraphs: ParagraphRange | null;
	/** Whether it is on all of the object but its text. */
	readonly isBehindText: boolean;
	/** Its class as presetClass names it, such as entr or exit. */
	readonly kind: string;
	/** The number of its preset, and of the variant of that, or 0 without one. */
	readonly presetId: number;
	readonly presetSubtype: number;
	/** The number that it shares with the other effects of the same object that one choice made. */
	readonly group: string;
	readonly sequence: TextSequence;
	readonly behaviours: readonly Behaviour[];
	/** Whether it starts with a click, with the effect before it or after that one ends. */
	readonly start: "click" | "with" | "after";
	/** How long it waits after its start, and how long it lasts, in seconds. */
	readonly delay: number;
	readonly duration: number;
	/** The id of the object whose click starts it, or null while it plays in the slide's click steps. */
	readonly trigger: string | null;
	/** The p:cTn it was read from. */
	readonly source: XmlElement;
}

const STARTS: Readonly<Record<string, Effect["start"]>> = {
	withEffect: "with",
	afterEffect: "after",
};

/** How the text of an object plays, by what the build attribute of its p:bldP says. */
const SEQUENCES: Readonly<Record<string, TextSequence>> = {
	p: "By Paragraph",
	allAtOnce: "All at Once",
	cust: "By Paragraph",
};

/** The sequences of the objects of a slide, by the id of the object and the number of the group. */
type Builds = ReadonlyMap<string, TextSequence>;

function buildsOf(timing: XmlElement | undefined): Builds {
	const builds = childrenNamed(findChild(timing, "p:bldLst"), "p:bldP");
	return new Map(
		builds.map(({ attributes: { spid, grpId = "0", build = "whole" } }) => [
			`${spid} ${grpId}`,
			SEQUENCES[build] ?? "As One Object",
		]),
	);
}

function paragraphsOf(target: XmlElement | undefined): ParagraphRange | null {
	const range = findChild(target, "p:txEl/p:pRg");
	if (range === undefined) return null;
	return { first: numberAttribute(range, "st", 0), last: numberAttribute(range, "end", 0) };
}

/** Reads the effect whose p:cTn is `node`. */
export function readEffect(node: XmlElement, trigger: string | null, builds: Builds): Effect {
	const [aimed] = elementsNamed(node, "p:spTgt");
	const target = aimed?.attributes.spid ?? "";
	const group = node.attributes.grpId ?? "0";
	const behaviours = readBehaviours(node);
	return {
		target,
		paragraphs: paragraphsOf(aimed),
		isBehindText: findChild(aimed, "p:bg") !== undefined,
		kind: node.attributes.presetClass ?? "",
		presetId: numberAttribute(node, "presetID", 0),
		presetSubtype: numberAttribute(node, "presetSubtype", 0),
		group,
		sequence: builds.get(`${target} ${group}`) ?? "As One Object",
		behaviours,
		start: STARTS[node.attributes.nodeType ?? ""] ?? "click",
		delay: delayOf(node),
		duration: Math.max(0, ...behaviours.map(endOf)),
		trigger,
		source: node,
	};
}

/** The id of the object whose click starts the effects of a p:seq, or null for the slide's click steps. */
function triggerOf(sequence: XmlElement): string | null {
	const time = findChild(sequence, "p:cTn");
	if (time?.attributes.nodeType !== "interactiveSeq") return null;
	return findChild(time, "p:stCondLst/p:cond/p:tgtEl/p:spTgt")?.attributes.spid ?? null;
}

/** The effects of the slide whose root element is `root`, in the order they play. */
export function effectsOf(root: XmlElement): Effect[] {
	const timing = findChild(root, "p:timing");
	const builds = buildsOf(timing);
	return elementsNamed(timing, "p:seq").flatMap((sequence) =>
		elementsNamed(sequence, "p:cTn")
			.filter(({ attributes }) => attributes.presetClass !== undefined)
			.map((node) => readEffect(node, triggerOf(sequence), builds)),
	);
}
