import { type Formula, readFormula } from "./effect-formula.ts";
import { motionPoints } from "./motion-path.ts";
import type { Point } from "./turn-point.ts";
import {
	childElements,
	childrenNamed,
	elementsNamed,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

/** When a behaviour of an effect plays, after the effect starts. Times are seconds. */
interface Timing {
	readonly delay: number;
	readonly duration: number;
	/** How often it plays. */
	readonly repeats: number;
	/** Whether it plays back to its start each time. */
	readonly returns: boolean;
	/** Whether what it did stays when it is over. */
	readonly holds: boolean;
	/** The shares of its time in which it gets faster and slower. */
	readonly accelerates: number;
	readonly decelerates: number;
}

/** A value at a share of a behaviour's time, or its formula by how far it has come. */
interface Key {
	readonly at: number;
	readonly value: Formula;
	/** What the value goes through on its way to the next key, given the value itself as `$`. */
	readonly formula: Formula | undefined;
}

/** What a behaviour colours: the object's fill, its outline or its text. */
export type ColouredPart = "fill" | "line" | "text";

/** A change of a colour: to another one, or of its hue in degrees and its saturation and lightness, from -1 to 1. */
export interface ColourTarget {
	readonly to: XmlElement | undefined;
	readonly shift: readonly [number, number, number] | undefined;
}

/** What a behaviour does to its object. */
type Deed =
	/** Shows or hides it through a filter such as fade or wipe(down). `strength` is how much of it applies by the share of its time. */
	| {
			readonly kind: "filter";
			readonly filter: string;
			readonly isIn: boolean;
			readonly strength: readonly (readonly [number, number])[];
	  }
	| { readonly kind: "value"; readonly attribute: string; readonly keys: readonly Key[] }
	/** Scales it by factors across and down. */
	| { readonly kind: "scale"; readonly from: Point; readonly to: Point }
	/** Turns it by degrees clockwise. */
	| { readonly kind: "turn"; readonly from: number; readonly to: number }
	| { readonly kind: "move"; readonly points: readonly Point[] }
	| ({ readonly kind: "colour"; readonly part: ColouredPart } & ColourTarget)
	| { readonly kind: "set"; readonly attribute: string; readonly value: string };

export type Behaviour = Timing & Deed;

/** The parts that the names of colours in a file stand for. */
const COLOURED_PARTS: Readonly<Record<string, ColouredPart>> = {
	fillcolor: "fill",
	"fill.color": "fill",
	"stroke.color": "line",
	"style.color": "text",
};

/** A time that a file gives in milliseconds, in seconds: 0 for one without an end, or none at all. */
function secondsOf(parent: XmlElement | undefined, name: string): number {
	return Math.max(0, numberAttribute(parent, name, 0)) / 1000;
}

/** How long a time node waits after its start, in seconds. */
export function delayOf(node: XmlElement | undefined): number {
	return secondsOf(findChild(node, "p:stCondLst/p:cond"), "delay");
}

/** A share that a file gives in 100,000ths, within 0 and 1. */
function shareOf(parent: XmlElement | undefined, name: string): number {
	return Math.min(1, Math.max(0, numberAttribute(parent, name, 0) / 100_000));
}

function readTiming(time: XmlElement | undefined): Timing {
	const duration = secondsOf(time, "dur");
	return {
		delay: delayOf(time),
		duration,
		repeats: Math.max(1, numberAttribute(time, "repeatCount", 1000) / 1000),
		returns: time?.attributes.autoRev === "1",
		// What takes no time, or has no end, stays.
		holds: time?.attributes.fill === "hold" || duration === 0,
		accelerates: shareOf(time, "accel"),
		decelerates: shareOf(time, "decel"),
	};
}

function attributeOf(node: XmlElement): string {
	const [name] = elementsNamed(findChild(node, "p:cBhvr/p:attrNameLst"), "p:attrName");
	return (name?.children ?? []).filter((child) => typeof child === "string").join("");
}

/** The value that a p:val or p:to holds, whatever its kind. */
function valueText(holder: XmlElement | undefined): string {
	return childElements(holder)[0]?.attributes.val ?? "";
}

const STILL: Formula = () => Number.NaN;

function readKey(key: XmlElement): Key {
	const time = numberAttribute(key, "tm", 0) / 100_000;
	return {
		at: Math.min(1, Math.max(0, time)),
		value: readFormula(valueText(findChild(key, "p:val"))) ?? STILL,
		formula: readFormula(key.attributes.fmla ?? ""),
	};
}

/** The keys of a p:anim: those it lists, or the ends that its attributes give. */
function readKeys(node: XmlElement): Key[] {
	const listed = childrenNamed(findChild(node, "p:tavLst"), "p:tav").map(readKey);
	if (listed.length > 0) return listed;
	const ends = [
		{ at: 0, text: node.attributes.from },
		{ at: 1, text: node.attributes.to },
	];
	return ends.flatMap(({ at, text }) => {
		const value = text === undefined ? undefined : readFormula(text);
		return value === undefined ? [] : [{ at, value, formula: undefined }];
	});
}

/** The factors that a p:by, p:from or p:to of a p:animScale gives, or undefined without one. */
function readFactors(holder: XmlElement | undefined): Point | undefined {
	if (holder === undefined) return undefined;
	const factor = (name: string) => numberAttribute(holder, name, 100_000) / 100_000;
	return { x: factor("x"), y: factor("y") };
}

const FULL_SIZE: Point = { x: 1, y: 1 };

function readShift(colour: XmlElement | undefined): ColourTarget["shift"] {
	const shift = findChild(colour, "p:hsl");
	if (shift === undefined) return undefined;
	const part = (name: string, unit: number) => numberAttribute(shift, name, 0) / unit;
	return [part("h", 60_000), part("s", 100_000), part("l", 100_000)];
}

/** How much of a filter applies over its time, as its tmFilter gives pairs of a time and a strength. */
function readStrength(time: XmlElement | undefined): [number, number][] {
	const pairs = (time?.attributes.tmFilter ?? "").split(";").slice(0, 100);
	return pairs.flatMap((pair): [number, number][] => {
		const [at = Number.NaN, strength = Number.NaN] = pair.split(",").map(Number.parseFloat);
		return Number.isFinite(at) && Number.isFinite(strength) ? [[at, strength]] : [];
	});
}

function readTurn({ attributes }: XmlElement): Deed {
	const angle = (text: string | undefined) => Number.parseFloat(text ?? "") / 60_000;
	const from = angle(attributes.from) || 0;
	const by = angle(attributes.by);
	return {
		kind: "turn",
		from,
		to: Number.isNaN(by) ? angle(attributes.to) || 0 : from + by,
	};
}

/** Reads what each kind of behaviour does, by its element's name. */
const DEEDS: Readonly<Record<string, (node: XmlElement) => Deed | undefined>> = {
	"p:animEffect": (node) => ({
		kind: "filter",
		filter: node.attributes.filter ?? "",
		isIn: node.attributes.transition !== "out",
		strength: readStrength(findChild(node, "p:cBhvr/p:cTn")),
	}),
	"p:anim": (node) => ({ kind: "value", attribute: attributeOf(node), keys: readKeys(node) }),
	"p:animScale": (node) => ({
		kind: "scale",
		from: readFactors(findChild(node, "p:from")) ?? FULL_SIZE,
		to: readFactors(findChild(node, "p:by") ?? findChild(node, "p:to")) ?? FULL_SIZE,
	}),
	"p:animRot": readTurn,
	"p:animMotion": (node) => ({ kind: "move", points: motionPoints(node.attributes.path ?? "") }),
	"p:animClr": (node) => {
		const part = COLOURED_PARTS[attributeOf(node)];
		if (part === undefined) return undefined;
		const shift = readShift(findChild(node, "p:by"));
		return { kind: "colour", part, to: findChild(node, "p:to"), shift };
	},
	"p:set": (node) => ({
		kind: "set",
		attribute: attributeOf(node),
		value: valueText(findChild(node, "p:to")),
	}),
};

/** What an effect sets to show or hide its object, which its class tells already. */
const VISIBILITY = "style.visibility";

/** The behaviours of the effect whose p:cTn is `effect`, without those that Slides does not play. */
export function readBehaviours(effect: XmlElement): Behaviour[] {
	return childElements(findChild(effect, "p:childTnLst")).flatMap((node) => {
		const deed = DEEDS[node.name]?.(node);
		const timing = readTiming(findChild(node, "p:cBhvr/p:cTn"));
		if (deed === undefined) return [];
		return deed.kind === "set" && deed.attribute === VISIBILITY ? [] : [{ ...timing, ...deed }];
	});
}

/** When a behaviour ends after its effect starts, in seconds, played as often as it repeats. */
export function endOf({ delay, duration, repeats, returns }: Behaviour): number {
	return delay + duration * repeats * (returns ? 2 : 1);
}
