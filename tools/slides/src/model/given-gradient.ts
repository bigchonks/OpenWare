import { t } from "../text.ts";
import {
	choice,
	finiteNumber,
	givenText,
	optionalFlag,
	optionalNumberFrom,
	transparencyOf,
} from "./arguments.ts";
import type { Arguments } from "./command.ts";
import type { DrawnFill } from "./fill.ts";
import { fillColour } from "./fill-colour.ts";
import { givenColour } from "./given-colour.ts";
import {
	changedGradient,
	firstGradient,
	GRADIENT_FOCUSES,
	GRADIENT_TYPES,
	type GradientChange,
	PRESET_ACCENTS,
	PRESET_KINDS,
	presetGradient,
	presetName,
} from "./gradient-settings.ts";
import { stopElement } from "./gradient-variations.ts";
import { withBrightness } from "./named-colour.ts";
import type { XmlElement } from "./xml.ts";

/** The fewest and the most stops that a gradient can be given. */
export const STOP_COUNT = { least: 2, most: 100 } as const;

/** The a:gradFill that a fill is, or undefined for another fill. */
export function gradientOf({ kind, source }: DrawnFill): XmlElement | undefined {
	return kind === "gradient" ? (source ?? undefined) : undefined;
}

/** The share of 100 percent that an argument holds from `least`, or undefined when it is left out. */
function percentFrom(args: Arguments, name: string, least: number): number | undefined {
	return optionalNumberFrom(args, name, {
		label: name,
		least,
		most: 100,
		problem: "problem.range",
	});
}

/** The stop that an entry of the argument stops gives. Throws when it gives none. */
function givenStop(entry: unknown): XmlElement {
	if (typeof entry !== "object" || entry === null) throw new Error(t("problem.stops", STOP_COUNT));
	const stop: Arguments = { ...entry };
	const position = percentFrom({ position: finiteNumber(stop, "position") }, "position", 0) ?? 0;
	const brightness = percentFrom(stop, "brightness", -100) ?? 0;
	const colour = givenColour(givenText(stop, "colour"), transparencyOf(stop));
	return stopElement(position, brightness === 0 ? colour : withBrightness(colour, brightness));
}

function givenStops({ stops }: Arguments): XmlElement[] | undefined {
	if (stops === undefined) return undefined;
	const { least, most } = STOP_COUNT;
	if (!Array.isArray(stops) || stops.length < least || stops.length > most) {
		throw new Error(t("problem.stops", STOP_COUNT));
	}
	return stops.map(givenStop);
}

/** The gradient of the preset that the argument names, or undefined when it is left out. */
function givenPreset(args: Arguments): XmlElement | undefined {
	const presets = PRESET_KINDS.flatMap((kind) =>
		PRESET_ACCENTS.map((accent) => ({ kind, accent, name: presetName(kind, accent) })),
	);
	const names = presets.map(({ name }) => name);
	const chosen = choice(args, "preset", { choices: names, usual: undefined });
	const preset = presets.find(({ name }) => name === chosen);
	return preset && presetGradient(preset.kind, preset.accent);
}

function givenChange(args: Arguments): GradientChange {
	return {
		type: choice(args, "type", { choices: GRADIENT_TYPES, usual: undefined }),
		direction: choice(args, "direction", { choices: GRADIENT_FOCUSES, usual: undefined }),
		angle: optionalNumberFrom(args, "angle", {
			label: "angle",
			least: 0,
			most: 359.9,
			problem: "problem.range",
		}),
		stops: givenStops(args),
		rotateWithShape: optionalFlag(args, "rotateWithShape"),
	};
}

/** Reads the settings of a gradient, and gives what makes a fill a gradient with them. What they leave out stays as it is. */
export function givenGradient(args: Arguments): (fill: DrawnFill) => XmlElement {
	const [preset, change] = [givenPreset(args), givenChange(args)];
	return (fill) =>
		changedGradient(preset ?? gradientOf(fill) ?? firstGradient(fillColour(fill)), change);
}
