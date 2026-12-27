import type { EffectClass, GalleryEffect } from "./effect-gallery.ts";
import { PRESET_CLASSES, readPreset } from "./effect-gallery.ts";
import { type EffectPart, lengthOfParts, writePart } from "./effect-parts.ts";
import { withAnimation } from "./effect-sequence.ts";
import { type Effect, effectsOf, type TextSequence } from "./effects.ts";
import {
	childElements,
	element,
	elementsNamed,
	findChild,
	numberAttribute,
	replaceElement,
	replaceElements,
	withAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** An object to animate. */
export interface AnimatedObject {
	/** Its id on the slide. */
	readonly id: string;
	/** Whether it is a shape, whose text can be animated by itself. */
	readonly isShape: boolean;
	/** Whether it shows more than its text, such as a fill. */
	readonly hasBackground: boolean;
	/** The paragraphs of its text that are not empty, and whether each starts a step of its own when they play one by one. */
	readonly paragraphs: readonly { readonly index: number; readonly isFirst: boolean }[];
	/** How its text plays unless it is told otherwise. */
	readonly usualSequence: TextSequence;
}

/** An effect with the options and the text sequence to give it. */
export interface ChosenEffect {
	readonly effect: GalleryEffect;
	readonly chosen: readonly string[];
	readonly sequence: TextSequence;
}

const NODE_TYPES: Readonly<Record<Effect["start"], string>> = {
	click: "clickEffect",
	with: "withEffect",
	after: "afterEffect",
};

const BUILDS: Readonly<Record<TextSequence, string | undefined>> = {
	"As One Object": undefined,
	"All at Once": "allAtOnce",
	"By Paragraph": "p",
};

/** The number of the group that a new effect of an object is in. */
const NEW_GROUP = "0";
/** How much later than the one before it a letter starts, in percent of how long each plays. */
const LETTER_DELAY = 10;

/** The p:tgtEl of an object, or of what `inside` names of it. */
function targetOf(id: string, inside: readonly XmlElement[] = []): XmlElement {
	return element("p:tgtEl", {}, [element("p:spTgt", { spid: id }, inside)]);
}

function paragraphTarget(id: string, index: number): XmlElement {
	return targetOf(id, [element("p:txEl", {}, [element("p:pRg", { st: index, end: index })])]);
}

/** Shows or hides an object at once, `after` milliseconds into its effect. */
function visibility(target: XmlElement, isShown: boolean, after: number): XmlElement {
	const start = element("p:stCondLst", {}, [element("p:cond", { delay: after })]);
	return element("p:set", {}, [
		element("p:cBhvr", {}, [
			element("p:cTn", { dur: 1, fill: "hold" }, [start]),
			target,
			element("p:attrNameLst", {}, [element("p:attrName", {}, ["style.visibility"])]),
		]),
		element("p:to", {}, [element("p:strVal", { val: isShown ? "visible" : "hidden" })]),
	]);
}

/** What an effect does to its target, with what shows it first or hides it at last. */
function behaviours(
	kind: EffectClass,
	parts: readonly EffectPart[],
	target: XmlElement,
): XmlElement[] {
	const written = parts.map((part) => writePart(part, target, kind === "entrance"));
	if (kind === "entrance") return [visibility(target, true, 0), ...written];
	if (kind === "emphasis") return written;
	// An object that goes is hidden in the last millisecond.
	return [...written, visibility(target, false, Math.max(0, lengthOfParts(parts) - 1))];
}

/** What an effect is on, and when it starts. */
interface Aim {
	readonly target: XmlElement;
	/** The paragraph it is on, or null for all of the object, or all but its text. */
	readonly paragraph: number | null;
	readonly start: Effect["start"];
}

/** The time node of an effect on one target. */
function effectNode(
	{ effect, chosen }: ChosenEffect,
	{ target, start }: Aim,
	group: string,
): XmlElement {
	const { presetId, presetSubtype, parts } = effect.preset(chosen);
	const attributes = {
		presetID: presetId,
		presetClass: PRESET_CLASSES[effect.class],
		presetSubtype,
		fill: "hold",
		// The p:bldP of the shape names the same group.
		grpId: group,
		nodeType: NODE_TYPES[start],
	};
	const letters = element("p:iterate", { type: "lt" }, [
		element("p:tmPct", { val: LETTER_DELAY * 1000 }),
	]);
	const time = element("p:cTn", attributes, [
		element("p:stCondLst", {}, [element("p:cond", { delay: 0 })]),
		...(effect.isByLetter ? [letters] : []),
		element("p:childTnLst", {}, behaviours(effect.class, parts, target)),
	]);
	return element("p:par", {}, [time]);
}

/** What an object's effect is on, and when each part starts, as its text plays. */
function aimsOf(object: AnimatedObject, sequence: TextSequence, start: Effect["start"]): Aim[] {
	const { id, paragraphs, hasBackground } = object;
	if (sequence === "As One Object") {
		return [{ target: targetOf(id), paragraph: null, start }];
	}
	const behind = { target: targetOf(id, [element("p:bg")]), paragraph: null, start };
	const isTogether = sequence === "All at Once";
	const texts = paragraphs.map(({ index, isFirst }, place): Aim => {
		const isLed = isTogether ? hasBackground || place > 0 : place > 0 && !isFirst;
		return { target: paragraphTarget(id, index), paragraph: index, start: isLed ? "with" : start };
	});
	return hasBackground ? [behind, ...texts] : texts;
}

/** The time nodes of an effect on an object. */
function effectNodes(
	object: AnimatedObject,
	chosen: ChosenEffect,
	{ start, group }: Pick<Effect, "start" | "group">,
): XmlElement[] {
	const sequence = canPlayApart(object) ? chosen.sequence : "As One Object";
	return aimsOf(object, sequence, start).map((aim) => effectNode(chosen, aim, group));
}

/** Whether the text of an object can play apart from it. */
export function canPlayApart({ isShape, paragraphs }: AnimatedObject): boolean {
	return isShape && paragraphs.length > 0;
}

/** How a shape's text plays, as the slide's p:bldLst lists it. */
function buildOf(object: AnimatedObject, sequence: TextSequence, group: string): XmlElement[] {
	if (!object.isShape) return [];
	const attributes = {
		spid: object.id,
		grpId: group,
		build: canPlayApart(object) ? BUILDS[sequence] : undefined,
		animBg: object.hasBackground ? 1 : undefined,
	};
	return [element("p:bldP", attributes)];
}

/** Tells the effect that a time node of a slide holds, or undefined for one that is no effect. */
function effectReader(root: XmlElement): (node: XmlElement) => Effect | undefined {
	const known = new Map(effectsOf(root).map((effect) => [effect.source, effect]));
	return (node) => {
		const time = findChild(node, "p:cTn");
		return time && known.get(time);
	};
}

function withoutBuilds(builds: readonly XmlElement[], ids: ReadonlySet<string>): XmlElement[] {
	return builds.filter(({ attributes }) => !ids.has(attributes.spid ?? ""));
}

/** A slide's root element in which `objects` have an effect in place of their own, the first on a click and the others with it, or none for null. */
export function withEffect(
	root: XmlElement,
	objects: readonly AnimatedObject[],
	given: Omit<ChosenEffect, "sequence"> | null,
): XmlElement {
	const ids = new Set(objects.map(({ id }) => id));
	const effectIn = effectReader(root);
	const isTheirs = (node: XmlElement) => ids.has(effectIn(node)?.target ?? "");
	const added = objects.flatMap((object, index) => {
		if (given === null) return [];
		const chosen = { ...given, sequence: object.usualSequence };
		const start = index === 0 ? "click" : "with";
		return effectNodes(object, chosen, { start, group: NEW_GROUP });
	});
	return withAnimation(root, {
		effects(effects, isMain) {
			const kept = effects.filter((node) => !isTheirs(node));
			const first = effects.findIndex(isTheirs);
			if (!isMain) return kept;
			const place = first === -1 ? kept.length : first;
			return kept.toSpliced(place, 0, ...added);
		},
		builds: (builds) => [
			...withoutBuilds(builds, ids),
			...(given === null
				? []
				: objects.flatMap((object) => buildOf(object, object.usualSequence, NEW_GROUP))),
		],
	});
}

/** Changes the time node of each effect on some objects. */
function withEachEffect(
	root: XmlElement,
	ids: ReadonlySet<string>,
	change: (node: XmlElement, effect: Effect) => XmlElement,
): XmlElement {
	const effectIn = effectReader(root);
	return withAnimation(root, {
		effects: (effects) =>
			effects.map((node) => {
				const effect = effectIn(node);
				return effect !== undefined && ids.has(effect.target) ? change(node, effect) : node;
			}),
	});
}

/** The time node of an effect with its p:cTn changed. */
function withTime(node: XmlElement, change: (time: XmlElement) => XmlElement): XmlElement {
	const time = findChild(node, "p:cTn");
	return time === undefined ? node : replaceElement(node, time, change(time));
}

/** The p:cTn of a behaviour or an effect, starting `delay` milliseconds after what holds it. */
function withDelayOf(time: XmlElement, delay: number): XmlElement {
	const start = element("p:stCondLst", {}, [element("p:cond", { delay })]);
	const others = childElements(time).filter(({ name }) => name !== "p:stCondLst");
	return withChildren(time, [start, ...others]);
}

/** Whether an effect plays with another one of the same object, as a point under another one does. */
function isFollower(object: AnimatedObject, { sequence, paragraphs }: Effect): boolean {
	const paragraph = paragraphs?.first ?? null;
	const aim = aimsOf(object, sequence, "click").find((each) => each.paragraph === paragraph);
	return aim?.start === "with";
}

/** A slide's root element in which the effects on `objects` start as `start` tells. The paragraphs that play with the one before them go on doing so. */
export function withStart(
	root: XmlElement,
	objects: readonly AnimatedObject[],
	start: Effect["start"],
): XmlElement {
	const byId = new Map(objects.map((object) => [object.id, object]));
	return withEachEffect(root, new Set(byId.keys()), (node, effect) => {
		const object = byId.get(effect.target);
		if (object === undefined || isFollower(object, effect)) return node;
		return withTime(node, (time) => withAttribute(time, "nodeType", NODE_TYPES[start]));
	});
}

/** A slide's root element in which the effects on the objects with `ids` wait `seconds` after their start. */
export function withDelay(root: XmlElement, ids: ReadonlySet<string>, seconds: number): XmlElement {
	return withEachEffect(root, ids, (node) =>
		withTime(node, (time) => withDelayOf(time, Math.round(seconds * 1000))),
	);
}

/** The p:cTn of a behaviour as many times as long as `factor`, and as much later. */
function stretchedTime(time: XmlElement, factor: number): XmlElement {
	const duration = numberAttribute(time, "dur", 0);
	const delay = numberAttribute(findChild(time, "p:stCondLst/p:cond"), "delay", 0);
	// What shows an object at first, or hides it in the last millisecond, still takes no time.
	if (duration <= 1) {
		return delay === 0 ? time : withDelayOf(time, Math.round((delay + 1) * factor) - 1);
	}
	const [start, end] = [Math.round(delay * factor), Math.round((delay + duration) * factor)];
	const longer = withAttribute(time, "dur", String(Math.max(1, end - start)));
	return delay === 0 ? longer : withDelayOf(longer, start);
}

/** The time node of an effect as many times as long as `factor`. */
function stretchedNode(node: XmlElement, factor: number): XmlElement {
	const times = elementsNamed(findChild(node, "p:cTn/p:childTnLst"), "p:cTn");
	return replaceElements(node, new Map(times.map((time) => [time, stretchedTime(time, factor)])));
}

/** A slide's root element in which the effects on the objects with `ids` last `seconds`, but for those that take no time. */
export function withDuration(
	root: XmlElement,
	ids: ReadonlySet<string>,
	seconds: number,
): XmlElement {
	return withEachEffect(root, ids, (node, { duration }) =>
		duration === 0 ? node : stretchedNode(node, seconds / duration),
	);
}

/** The time nodes of an effect with other options, that start and last as the ones before. */
function reshapedNodes(object: AnimatedObject, chosen: ChosenEffect, before: Effect): XmlElement[] {
	const { delay, duration } = before;
	const usual = lengthOfParts(chosen.effect.preset(chosen.chosen).parts) / 1000;
	return effectNodes(object, chosen, before).map((node) => {
		const timed = withTime(node, (time) => withDelayOf(time, Math.round(delay * 1000)));
		return usual === 0 || usual === duration ? timed : stretchedNode(timed, duration / usual);
	});
}

/** What tells an effect of an object from its others: the nodes of one effect are all of one preset and in one group. */
function effectKey({ kind, presetId, group }: Effect): string {
	return [kind, presetId, group].join(" ");
}

/** The options that an effect has, and how its text plays. */
type OptionChange = (before: ChosenEffect) => ChosenEffect;

/** A slide's root element in which each effect on `object` has other options, or its text plays in another sequence, as `change` tells. An effect that Slides does not offer stays as it is. */
export function withOptions(
	root: XmlElement,
	object: AnimatedObject,
	change: OptionChange,
): XmlElement {
	const effectIn = effectReader(root);
	const reshaped = new Set<string>();
	const sequences = new Map<string, TextSequence>();
	const reshape = (node: XmlElement): XmlElement[] => {
		const effect = effectIn(node);
		const preset = effect?.target === object.id ? readPreset(effect.source) : undefined;
		if (effect === undefined || preset === undefined) return [node];
		if (reshaped.has(effectKey(effect))) return [];
		reshaped.add(effectKey(effect));
		const chosen = change({ ...preset, sequence: effect.sequence });
		sequences.set(effect.group, chosen.sequence);
		return reshapedNodes(object, chosen, effect);
	};
	const changed = withAnimation(root, { effects: (effects) => effects.flatMap(reshape) });
	const isListed = ({ attributes: { spid, grpId = NEW_GROUP } }: XmlElement) =>
		spid === object.id && sequences.has(grpId);
	return withAnimation(changed, {
		effects: (effects) => effects,
		builds: (builds) => [
			...builds.filter((build) => !isListed(build)),
			...[...sequences].flatMap(([group, sequence]) => buildOf(object, sequence, group)),
		],
	});
}
