import { readEffect } from "./effects.ts";
import {
	childElements,
	element,
	elementsNamed,
	findChild,
	replaceElement,
	withAttribute,
	withChildren,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** What a slide's root element holds, in the order that Office Open XML wants. A newer transition comes in an mc:AlternateContent. */
const SLIDE_ORDER = [
	"p:cSld",
	"p:clrMapOvr",
	"mc:AlternateContent",
	"p:transition",
	"p:timing",
	"p:extLst",
];

/** What a p:timing holds, in order. */
const TIMING_ORDER = ["p:tnLst", "p:bldLst", "p:extLst"];

/** What the main sequence is called where another node names it, until all nodes get their numbers. */
const MAIN_ID = "main";

/** Changes the effects of a sequence. `isMain` tells whether they are the slide's click steps, and not what a click on an object starts. */
type SequenceChange = (effects: readonly XmlElement[], isMain: boolean) => readonly XmlElement[];

/** How a slide's animation changes. */
interface AnimationChange {
	readonly effects: SequenceChange;
	/** Changes how the text of the slide's objects plays, as its p:bldLst lists it. */
	readonly builds?: (builds: readonly XmlElement[]) => readonly XmlElement[];
}

/** The effects inside a time node, in order, without the nodes that only group them. */
function effectsIn(node: XmlElement): XmlElement[] {
	const time = findChild(node, "p:cTn");
	const held = findChild(time, "p:childTnLst");
	if (held === undefined || time?.attributes.presetClass !== undefined) return [node];
	return childElements(held).flatMap(effectsIn);
}

/** A p:par that holds `children` and starts as its p:stCondLst tells. */
function parallel(conditions: readonly XmlElement[], children: readonly XmlElement[]): XmlElement {
	const time = element("p:cTn", { fill: "hold" }, [
		element("p:stCondLst", {}, conditions),
		element("p:childTnLst", {}, children),
	]);
	return element("p:par", {}, [time]);
}

function startAfter(delay: number | "indefinite"): XmlElement {
	return element("p:cond", { delay });
}

/** The effects that start together, once those before them in their step are over. */
interface Turn {
	readonly delay: number;
	readonly effects: XmlElement[];
}

/** A click step, or what plays before the first click. */
interface Step {
	readonly isClicked: boolean;
	readonly turns: Turn[];
	/** When its effects so far are over, in milliseconds. */
	end: number;
}

/** Puts effects in the click steps that they play in. */
function stepsOf(effects: readonly XmlElement[]): Step[] {
	const steps: Step[] = [];
	for (const node of effects) {
		const time = findChild(node, "p:cTn") ?? node;
		const { start, delay, duration } = readEffect(time, null, new Map());
		const isEffect = time.attributes.presetClass !== undefined;
		const isClicked = isEffect && start === "click";
		if (isClicked || steps.length === 0) steps.push({ isClicked, turns: [], end: 0 });
		const step = steps.at(-1);
		if (step === undefined) continue;
		if (step.turns.length === 0) step.turns.push({ delay: 0, effects: [] });
		else if (start === "after") step.turns.push({ delay: step.end, effects: [] });
		const turn = step.turns.at(-1);
		turn?.effects.push(node);
		const ends = (turn?.delay ?? 0) + Math.round((delay + duration) * 1000);
		step.end = Math.max(step.end, ends);
	}
	return steps;
}

/** What starts a step: a click, or for one before any click its slide as it shows. */
function stepConditions(isClicked: boolean, isMain: boolean): XmlElement[] {
	if (!isMain) return [startAfter(0)];
	if (isClicked) return [startAfter("indefinite")];
	const shows = element("p:cond", { evt: "onBegin", delay: 0 }, [
		element("p:tn", { val: MAIN_ID }),
	]);
	return [startAfter("indefinite"), shows];
}

/** The time nodes of a sequence that plays `effects`. */
function stepNodes(effects: readonly XmlElement[], isMain: boolean): XmlElement[] {
	return stepsOf(effects).map(({ isClicked, turns }) =>
		parallel(
			stepConditions(isClicked, isMain),
			turns.map((turn) => parallel([startAfter(turn.delay)], turn.effects)),
		),
	);
}

/** A condition list of the main sequence, which goes on or back as the show does. */
function slideCondition(name: string, evt: string): XmlElement {
	const target = element("p:tgtEl", {}, [element("p:sldTgt")]);
	return element(name, {}, [element("p:cond", { evt, delay: 0 }, [target])]);
}

/** The sequence of a slide's click steps, which holds none yet. */
function emptySequence(): XmlElement {
	const attributes = { dur: "indefinite", nodeType: "mainSeq" };
	return element("p:seq", { concurrent: 1, nextAc: "seek" }, [
		element("p:cTn", attributes, [element("p:childTnLst")]),
		slideCondition("p:prevCondLst", "onPrev"),
		slideCondition("p:nextCondLst", "onNext"),
	]);
}

/** The time nodes of a slide that has none yet. */
function emptyRoot(): XmlElement {
	const attributes = { dur: "indefinite", restart: "never", nodeType: "tmRoot" };
	const time = element("p:cTn", attributes, [element("p:childTnLst")]);
	return element("p:tnLst", {}, [element("p:par", {}, [time])]);
}

/** `parent` with the element at `path` below it holding `children` in place of its own. */
function withInside(
	parent: XmlElement,
	[name, ...path]: readonly string[],
	children: readonly XmlElement[],
): XmlElement {
	if (name === undefined) return withChildren(parent, children);
	const inside = findChild(parent, name);
	return inside === undefined
		? parent
		: replaceElement(parent, inside, withInside(inside, path, children));
}

/** A sequence with its effects changed: itself when they stay, or nothing when none is left. */
function changedSequence(sequence: XmlElement, change: SequenceChange): XmlElement[] {
	const effects = childElements(findChild(sequence, "p:cTn/p:childTnLst")).flatMap(effectsIn);
	const changed = change(effects, isMainSequence(sequence));
	const isSame =
		changed.length === effects.length && changed.every((each, index) => each === effects[index]);
	if (isSame) return changed.length === 0 ? [] : [sequence];
	if (changed.length === 0) return [];
	const held = stepNodes(changed, isMainSequence(sequence));
	return [withInside(sequence, ["p:cTn", "p:childTnLst"], held)];
}

function isMainSequence(node: XmlElement): boolean {
	return findChild(node, "p:cTn")?.attributes.nodeType === "mainSeq";
}

/** Numbers the time nodes of a slide in their order, and names them anew where others wait for them. */
function numbered(timing: XmlElement): XmlElement {
	const numbers = new Map<string, string>();
	const times = elementsNamed(timing, "p:cTn");
	for (const [index, { attributes }] of times.entries()) {
		const number = String(index + 1);
		if (attributes.id !== undefined) numbers.set(attributes.id, number);
		if (attributes.nodeType === "mainSeq") numbers.set(MAIN_ID, number);
	}
	let last = 0;
	const withNumber = (node: XmlElement): XmlElement => {
		const { id: _, ...others } = node.attributes;
		last += 1;
		return { ...node, attributes: { id: String(last), ...others } };
	};
	const renamed = (node: XmlElement): XmlElement => {
		const own = node.name === "p:cTn" ? withNumber(node) : node;
		const waited = node.name === "p:tn" ? numbers.get(node.attributes.val ?? "") : undefined;
		const named = waited === undefined ? own : withAttribute(own, "val", waited);
		return withChildren(
			named,
			named.children.map((child) => (typeof child === "string" ? child : renamed(child))),
		);
	};
	return renamed(timing);
}

/** The nodes of a slide's animation with the effects of each sequence changed. The click steps come before what clicks on objects start. */
function changedNodes(nodes: readonly XmlElement[], change: SequenceChange): XmlElement[] {
	const all = nodes.some(isMainSequence) ? nodes : [emptySequence(), ...nodes];
	return all.flatMap((node) => (node.name === "p:seq" ? changedSequence(node, change) : [node]));
}

/** A slide's root element with its animation changed. */
export function withAnimation(root: XmlElement, change: AnimationChange): XmlElement {
	const timing = findChild(root, "p:timing") ?? element("p:timing");
	const path = ["p:par", "p:cTn", "p:childTnLst"];
	const given = findChild(timing, "p:tnLst");
	const list = given && findChild(given, path.join("/")) ? given : emptyRoot();
	const held = childElements(findChild(list, path.join("/")));
	const nodes = changedNodes(held, change.effects);
	const isSame = nodes.length === held.length && nodes.every((node, at) => node === held[at]);
	const listed = childElements(findChild(timing, "p:bldLst"));
	const builds = change.builds?.(listed) ?? listed;
	if (isSame && builds === listed) return root;
	const changed = withElements(timing, {
		order: TIMING_ORDER,
		replaced: ["p:tnLst", "p:bldLst"],
		added: [
			withInside(list, path, nodes),
			...(builds.length === 0 ? [] : [element("p:bldLst", {}, builds)]),
		],
	});
	return withElements(root, {
		order: SLIDE_ORDER,
		replaced: ["p:timing"],
		added: nodes.length === 0 ? [] : [numbered(changed)],
	});
}
