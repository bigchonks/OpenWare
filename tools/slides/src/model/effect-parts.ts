import { element, type XmlElement } from "./xml.ts";

/** When a part of an effect plays, in milliseconds after the effect starts. */
interface PartTime {
	readonly time: number;
	/** How long after the effect it starts, or 0 when it is left out. */
	readonly after?: number;
	readonly accelerates?: number;
	readonly decelerates?: number;
	/** Whether it plays back to its start. */
	readonly returns?: boolean;
	/** Whether what it did goes when it is over. */
	readonly ends?: boolean;
}

/** A value at a share of a part's time, in percent, as the formulas of Office Open XML write it. */
type ValueKey = readonly [at: number, value: string];

/** A part of an effect: one thing that it does to its object. */
export type EffectPart = PartTime &
	(
		| { readonly kind: "filter"; readonly filter: string; readonly strength?: string }
		| {
				readonly kind: "value";
				readonly attribute: string;
				readonly keys: readonly ValueKey[];
				/** What the value goes through between the keys, given the value as `$`. */
				readonly formula?: string;
		  }
		| { readonly kind: "scale"; readonly x: number; readonly y: number }
		| { readonly kind: "turn"; readonly degrees: number }
		| { readonly kind: "move"; readonly path: string }
		| { readonly kind: "colour"; readonly attribute: string; readonly scheme: string }
		| {
				readonly kind: "shift";
				readonly attribute: string;
				/** The changes of the hue in degrees, and of the saturation and lightness in percent. */
				readonly by: readonly [hue: number, saturation: number, lightness: number];
		  }
		| { readonly kind: "set"; readonly attribute: string; readonly value: string }
	);

/** How long a part takes in all, in milliseconds. */
function lengthOf({ time, returns }: EffectPart): number {
	return returns ? 2 * time : time;
}

/** How long the parts of an effect last together, in milliseconds. */
export function lengthOfParts(parts: readonly EffectPart[]): number {
	return Math.max(0, ...parts.map((part) => (part.after ?? 0) + lengthOf(part)));
}

/** The parts of an effect that takes an object away as these bring it in: each from its end to its start. */
export function reversedParts(parts: readonly EffectPart[]): EffectPart[] {
	const total = lengthOfParts(parts);
	return parts.map((part) => {
		const { accelerates = 0, decelerates = 0 } = part;
		const reversed = {
			...part,
			after: total - (part.after ?? 0) - lengthOf(part),
			accelerates: decelerates,
			decelerates: accelerates,
		};
		if (reversed.kind !== "value") return reversed;
		return {
			...reversed,
			keys: reversed.keys.map(([at, value]): ValueKey => [100 - at, value]).toReversed(),
		};
	});
}

function percent(share: number | undefined): number | undefined {
	return share ? Math.round(share * 100_000) : undefined;
}

function timeOf(part: EffectPart): XmlElement {
	const attributes = {
		dur: part.time,
		accel: percent(part.accelerates),
		decel: percent(part.decelerates),
		autoRev: part.returns ? 1 : undefined,
		fill: part.ends ? undefined : "hold",
		tmFilter: part.kind === "filter" ? part.strength : undefined,
	};
	const start = element("p:cond", { delay: part.after ?? 0 });
	return element("p:cTn", attributes, [element("p:stCondLst", {}, [start])]);
}

/** What a part acts on, and when: `target` is its p:tgtEl. */
function behaviourOf(
	part: EffectPart,
	target: XmlElement,
	names: readonly string[],
	attributes: Readonly<Record<string, string>> = {},
): XmlElement {
	const list = names.map((name) => element("p:attrName", {}, [name]));
	const named = names.length === 0 ? [] : [element("p:attrNameLst", {}, list)];
	return element("p:cBhvr", attributes, [timeOf(part), target, ...named]);
}

function stringValue(value: string): XmlElement {
	return element("p:strVal", { val: value });
}

function keyElement([at, value]: ValueKey, formula: string | undefined): XmlElement {
	const isNumber = Number.isFinite(Number(value));
	const held = isNumber ? element("p:fltVal", { val: value }) : stringValue(value);
	return element("p:tav", { tm: Math.round(at * 1000), fmla: formula }, [
		element("p:val", {}, [held]),
	]);
}

/** The element of a part of an effect. `isIn` tells whether its filter shows the object or hides it. */
export function writePart(part: EffectPart, target: XmlElement, isIn: boolean): XmlElement {
	switch (part.kind) {
		case "filter":
			return element("p:animEffect", { transition: isIn ? "in" : "out", filter: part.filter }, [
				behaviourOf(part, target, []),
			]);
		case "value": {
			const last = part.keys.length - 1;
			const keys = part.keys.map((key, index) =>
				keyElement(key, index === last ? undefined : part.formula),
			);
			return element("p:anim", { calcmode: "lin", valueType: "num" }, [
				behaviourOf(part, target, [part.attribute], { additive: "base" }),
				element("p:tavLst", {}, keys),
			]);
		}
		case "scale":
			return element("p:animScale", {}, [
				behaviourOf(part, target, []),
				element("p:by", { x: part.x * 1000, y: part.y * 1000 }),
			]);
		case "turn":
			return element("p:animRot", { by: part.degrees * 60_000 }, [
				behaviourOf(part, target, ["r"]),
			]);
		case "move":
			return element(
				"p:animMotion",
				{ origin: "layout", path: part.path, pathEditMode: "relative" },
				[behaviourOf(part, target, ["ppt_x", "ppt_y"])],
			);
		case "colour":
			return element("p:animClr", { clrSpc: "rgb", dir: "cw" }, [
				behaviourOf(part, target, [part.attribute]),
				element("p:to", {}, [element("a:schemeClr", { val: part.scheme })]),
			]);
		case "shift": {
			const [hue, saturation, lightness] = part.by;
			const shift = { h: hue * 60_000, s: saturation * 1000, l: lightness * 1000 };
			return element("p:animClr", { clrSpc: "hsl", dir: "cw" }, [
				behaviourOf(part, target, [part.attribute]),
				element("p:by", {}, [element("p:hsl", shift)]),
			]);
		}
		default:
			return element("p:set", {}, [
				behaviourOf(part, target, [part.attribute]),
				element("p:to", {}, [stringValue(part.value)]),
			]);
	}
}
