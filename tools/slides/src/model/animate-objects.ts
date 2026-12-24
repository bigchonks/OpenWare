import { EFFECT_NODES, withoutTargets } from "./without-targets.ts";
import {
	childElements,
	childrenNamed,
	element,
	findChild,
	numberAttribute,
	replaceElement,
	withChildren,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** An effect that makes an object appear or go, at once or fading, as a file writes it. */
export interface EffectPreset {
	readonly presetClass: "entr" | "exit";
	readonly presetId: number;
	/** How long it fades in milliseconds, or 0 when it takes no time. */
	readonly fade: number;
}

/** An object to animate: its id on the slide, and whether it is a shape, whose text could be animated by itself. */
export interface AnimatedObject {
	readonly id: string;
	readonly isShape: boolean;
}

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

/** Gives the ids of a slide's time nodes, each one higher than the last. */
type NextId = () => number;

/** The highest id of the time nodes anywhere inside an element. */
function highestTimeId(parent: XmlElement | undefined): number {
	const own = parent?.name === "p:cTn" ? numberAttribute(parent, "id", 0) : 0;
	return childElements(parent).reduce((most, child) => Math.max(most, highestTimeId(child)), own);
}

/** The p:stCondLst of a time node that starts `delay` milliseconds after what holds it, or with a click when that is "indefinite". */
function startAfter(delay: number | "indefinite"): XmlElement {
	return element("p:stCondLst", {}, [element("p:cond", { delay })]);
}

/** A p:par that starts after `delay` and holds `children`. */
function parallel(
	id: number,
	delay: number | "indefinite",
	children: readonly XmlElement[],
): XmlElement {
	const time = element("p:cTn", { id, fill: "hold" }, [
		startAfter(delay),
		element("p:childTnLst", {}, children),
	]);
	return element("p:par", {}, [time]);
}

/** What a behaviour acts on: the whole object with the id `spid`. */
function targetOf(spid: string): XmlElement {
	return element("p:tgtEl", {}, [element("p:spTgt", { spid })]);
}

/** Shows or hides an object `delay` milliseconds into its effect. */
function visibility(id: number, spid: string, { isShown, delay }: Visibility): XmlElement {
	return element("p:set", {}, [
		element("p:cBhvr", {}, [
			element("p:cTn", { id, dur: 1, fill: "hold" }, [startAfter(delay)]),
			targetOf(spid),
			element("p:attrNameLst", {}, [element("p:attrName", {}, ["style.visibility"])]),
		]),
		element("p:to", {}, [element("p:strVal", { val: isShown ? "visible" : "hidden" })]),
	]);
}

interface Visibility {
	readonly isShown: boolean;
	readonly delay: number;
}

/** What an effect does to the object with the id `spid`, step by step. */
function behaviours(spid: string, preset: EffectPreset, nextId: NextId): XmlElement[] {
	const { presetClass, fade } = preset;
	const isShown = presetClass === "entr";
	// An object that fades out goes in the last millisecond.
	const change = (): XmlElement =>
		visibility(nextId(), spid, { isShown, delay: isShown ? 0 : Math.max(0, fade - 1) });
	const fading = (): XmlElement =>
		element("p:animEffect", { transition: isShown ? "in" : "out", filter: "fade" }, [
			element("p:cBhvr", {}, [element("p:cTn", { id: nextId(), dur: fade }), targetOf(spid)]),
		]);
	if (fade === 0) return [change()];
	return isShown ? [change(), fading()] : [fading(), change()];
}

/** An object's effect, which the first of a click step starts and the others play with. */
function effectNode(
	{ id: spid, isShape }: AnimatedObject,
	preset: EffectPreset,
	{ isFirst, nextId }: { isFirst: boolean; nextId: NextId },
): XmlElement {
	const attributes = {
		id: nextId(),
		presetID: preset.presetId,
		presetClass: preset.presetClass,
		presetSubtype: 0,
		fill: "hold",
		// The p:bldP of the shape names the same group.
		grpId: isShape ? 0 : undefined,
		nodeType: isFirst ? "clickEffect" : "withEffect",
	};
	const children = [startAfter(0), element("p:childTnLst", {}, behaviours(spid, preset, nextId))];
	return element("p:par", {}, [element("p:cTn", attributes, children)]);
}

/** One click step, in which all the objects play the effect. */
function clickStep(
	objects: readonly AnimatedObject[],
	preset: EffectPreset,
	nextId: NextId,
): XmlElement {
	const [stepId, partId] = [nextId(), nextId()];
	const effects = objects.map((object, index) =>
		effectNode(object, preset, { isFirst: index === 0, nextId }),
	);
	return parallel(stepId, "indefinite", [parallel(partId, 0, effects)]);
}

/** A condition list of the main sequence, which goes on or back as the show does. */
function slideCondition(name: string, evt: string): XmlElement {
	const target = element("p:tgtEl", {}, [element("p:sldTgt")]);
	return element(name, {}, [element("p:cond", { evt, delay: 0 }, [target])]);
}

/** The sequence of a slide's click steps, holding `step`. */
function mainSequence(step: XmlElement, nextId: NextId): XmlElement {
	const attributes = { id: nextId(), dur: "indefinite", nodeType: "mainSeq" };
	return element("p:seq", { concurrent: 1, nextAc: "seek" }, [
		element("p:cTn", attributes, [element("p:childTnLst", {}, [step])]),
		slideCondition("p:prevCondLst", "onPrev"),
		slideCondition("p:nextCondLst", "onNext"),
	]);
}

/** The time nodes of a slide that has none yet, holding `step`. */
function timeRoot(step: XmlElement, nextId: NextId): XmlElement {
	const attributes = {
		id: nextId(),
		dur: "indefinite",
		restart: "never",
		nodeType: "tmRoot",
	};
	const sequence = element("p:childTnLst", {}, [mainSequence(step, nextId)]);
	return element("p:tnLst", {}, [element("p:par", {}, [element("p:cTn", attributes, [sequence])])]);
}

/** A slide's p:tnLst with `step` after its other click steps. */
function withStep(list: XmlElement | undefined, step: XmlElement, nextId: NextId): XmlElement {
	const nodes = findChild(list, "p:par/p:cTn/p:childTnLst");
	if (list === undefined || nodes === undefined) return timeRoot(step, nextId);
	const steps = childrenNamed(nodes, "p:seq")
		.map((sequence) => findChild(sequence, "p:cTn"))
		.find((time) => time?.attributes.nodeType === "mainSeq");
	const held = findChild(steps, "p:childTnLst");
	if (held !== undefined) {
		return replaceElement(list, held, withChildren(held, [...held.children, step]));
	}
	// The click steps come before what clicks on objects and media play.
	const all = withChildren(nodes, [mainSequence(step, nextId), ...nodes.children]);
	return replaceElement(list, nodes, all);
}

/** A slide's p:bldLst with the shapes among `objects`, each of which plays as one with its text. */
function withBuilds(
	list: XmlElement | undefined,
	objects: readonly AnimatedObject[],
): XmlElement[] {
	const builds = objects
		.filter(({ isShape }) => isShape)
		.map(({ id }) => element("p:bldP", { spid: id, grpId: 0, animBg: 1 }));
	const all = [...childElements(list), ...builds];
	return all.length === 0 ? [] : [element("p:bldLst", {}, all)];
}

/** A slide's root element in which `objects` have the effect of `preset` in place of their own, in a click step after the others, or none for null. */
export function withEffect(
	root: XmlElement,
	objects: readonly AnimatedObject[],
	preset: EffectPreset | null,
): XmlElement {
	const left = withoutTargets(root, new Set(objects.map(({ id }) => id)), EFFECT_NODES);
	if (preset === null || objects.length === 0) return left;
	const timing = findChild(left, "p:timing") ?? element("p:timing");
	let last = highestTimeId(timing);
	const nextId = () => {
		last += 1;
		return last;
	};
	const step = clickStep(objects, preset, nextId);
	const changed = withElements(timing, {
		order: TIMING_ORDER,
		replaced: ["p:tnLst", "p:bldLst"],
		added: [
			withStep(findChild(timing, "p:tnLst"), step, nextId),
			...withBuilds(findChild(timing, "p:bldLst"), objects),
		],
	});
	return withElements(left, { order: SLIDE_ORDER, replaced: ["p:timing"], added: [changed] });
}
