import type { SlidesColour } from "@openware/tool-sdk/headless";
import { choice, optionalNumberFrom, optionalText, transparencyOf } from "../../model/arguments.ts";
import { withLineColour, withLineSettings, withoutLineColour } from "../../model/change-line.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { givenColour } from "../../model/given-colour.ts";
import type { DrawnLine } from "../../model/line.ts";
import {
	type GivenLineSettings,
	LINE_CHOICES,
	type LineChoice,
	type LineSettings,
	lineSettings,
} from "../../model/line-settings.ts";
import { withTransparency } from "../../model/named-colour.ts";
import { outlinedObjects } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { withOutline } from "../../model/shape-fill.ts";
import { takesArrows } from "../../model/takes-arrows.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";

/** The widest a line can be, in points. */
export const WIDEST = 1584;

/** The colour an outline gets that has none to keep. */
export const FIRST_COLOUR = "Accent 1";

/** The widths the Weight menu offers, in points, as it writes them. */
export const WEIGHTS = [
	["¼", 0.25],
	["½", 0.5],
	["¾", 0.75],
	["1", 1],
	["1½", 1.5],
	["2¼", 2.25],
	["3", 3],
	["4½", 4.5],
	["6", 6],
] as const;

/** The arrows of Arrow Style 1 to 11, in the order the Arrows menu shows them. */
export const ARROW_STYLES = [
	{ beginType: "none", endType: "none" },
	{ beginType: "none", endType: "arrow" },
	{ beginType: "arrow", endType: "none" },
	{ beginType: "arrow", endType: "arrow" },
	{ beginType: "none", endType: "open-arrow" },
	{ beginType: "open-arrow", endType: "none" },
	{ beginType: "open-arrow", endType: "open-arrow" },
	{ beginType: "none", endType: "stealth-arrow" },
	{ beginType: "oval-arrow", endType: "arrow" },
	{ beginType: "diamond-arrow", endType: "diamond-arrow" },
	{ beginType: "oval-arrow", endType: "oval-arrow" },
] as const satisfies readonly GivenLineSettings[];

/** The settings whose choices have names of their own. An arrow's size is named by its width and length together. */
type NamedChoice = Exclude<LineChoice, `${"begin" | "end"}${"Width" | "Length"}`>;

/** Where the catalog keeps the names of a setting's choices, after outline. */
type NameGroup<Name extends NamedChoice> = Name extends `${string}Type` ? "arrow" : Name;

type ChoiceKey = {
	[Name in NamedChoice]: `outline.${NameGroup<Name>}-${LineSettings[Name]}`;
}[NamedChoice];

/** The choices of a setting, with the names that menus and the Format Shape pane show. */
export function choicesOf<Name extends NamedChoice>(
	name: Name,
): { value: LineSettings[Name]; label: string }[] {
	const group = name.endsWith("Type") ? "arrow" : name;
	const values = Object.keys(LINE_CHOICES[name]) as LineSettings[Name][];
	return values.map((value) => ({ value, label: t(`outline.${group}-${value}` as ChoiceKey) }));
}

/** A command that changes outlines, and so is disabled while nothing that takes one is selected. */
function onOutlines(run: Command["run"]): Command {
	return { run, disabled: () => outlinedObjects().length === 0 };
}

function repaint(paint: (line: DrawnLine) => ReturnType<typeof withLineColour>): void {
	const items = outlinedObjects().map((object) => ({ object }));
	changeObjects(items, (source, { object }) => withOutline(source, paint(object.line)));
}

/** Outlines the selected objects with a colour, or without one gives the colours they have a transparency. */
function setColour(args: Arguments): void {
	const transparency = transparencyOf(args);
	const name = optionalText(args, "colour");
	const chosen = name === undefined ? undefined : givenColour(name, transparency);
	const usual = () => givenColour(FIRST_COLOUR, transparency);
	repaint((line) => {
		const kept = line.colourElement && withTransparency(line.colourElement, transparency);
		return withLineColour(line, chosen ?? kept ?? usual());
	});
}

/** The settings of a line that a call gives. Throws when one is not a value it can have. */
function givenSettings(args: Arguments): GivenLineSettings {
	const width = optionalNumberFrom(args, "width", {
		label: "width",
		least: 0,
		most: WIDEST,
		problem: "problem.range-points",
	});
	const names = Object.keys(LINE_CHOICES) as LineChoice[];
	const chosen = names.flatMap((name) => {
		const choices = Object.keys(LINE_CHOICES[name]);
		const value = choice(args, name, { choices, usual: undefined });
		return value === undefined ? [] : [[name, value] as const];
	});
	return {
		...(width === undefined ? {} : { width }),
		// What makes the dots round.
		...(args.dash === "round-dot" ? { cap: "round" } : {}),
		...(Object.fromEntries(chosen) as GivenLineSettings),
	};
}

/** The settings among `given` that an object takes: all, or for one that has no ends those of no arrow. */
function settingsFor(object: DrawnObject, given: GivenLineSettings): GivenLineSettings {
	if (takesArrows(object)) return given;
	const taken = Object.entries(given).filter(([name]) => !/^(begin|end)/.test(name));
	return Object.fromEntries(taken);
}

function setLine(args: Arguments): void {
	const given = givenSettings(args);
	if (Object.keys(given).length === 0) throw new Error(t("problem.line-settings"));
	const items = outlinedObjects()
		.map((object) => ({ object, settings: settingsFor(object, given) }))
		.filter(({ settings }) => Object.keys(settings).length > 0);
	changeObjects(items, (source, { object, settings }) =>
		withOutline(source, withLineSettings(object, settings)),
	);
}

/** The outline the selected objects have in common. */
interface ShownOutline {
	/** Its kind, or undefined where the objects differ or none is selected. */
	readonly kind: DrawnLine["kind"] | undefined;
	/** The first object's colour, or null when it has no one colour. */
	readonly colour: SlidesColour | null;
	/** The settings that all the objects share. */
	readonly settings: GivenLineSettings;
	/** Whether one of the objects has ends that take arrows. */
	readonly takesArrows: boolean;
}

/** What the Shape Outline menu and the Format Shape pane show of the selected objects' outline. */
export function outlineShown(): ShownOutline {
	const objects = outlinedObjects();
	const settings = objects.map(({ line }) => lineSettings(line));
	const names = Object.keys(settings[0] ?? {}) as (keyof LineSettings)[];
	const shared = names.flatMap((name) => {
		const value = commonValue(settings.map((each) => each[name]));
		return value === undefined ? [] : [[name, value] as const];
	});
	return {
		kind: commonValue(objects.map(({ line }) => line.kind)),
		colour: objects[0]?.line.colour ?? null,
		settings: Object.fromEntries(shared),
		takesArrows: objects.some(takesArrows),
	};
}

/** What the Format Shape pane's Line section shows, once `typed` is typed into it. */
function shownSettings(typed: Arguments): Arguments {
	const [first] = outlinedObjects();
	const opened = first === undefined ? {} : lineSettings(first.line);
	return { ...opened, ...givenSettings(typed) };
}

export const commands: Commands = {
	"shape.outline": onOutlines(setColour),
	"shape.no-outline": onOutlines(() => repaint(withoutLineColour)),
	"shape.line": { ...onOutlines(setLine), dialog: shownSettings },
};
