import type { Properties } from "./properties.ts";
import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** What w14:ligatures writes for each choice of ligatures, by the names that the Font dialog gives them. */
const LIGATURES = {
	None: "none",
	"Standard Only": "standard",
	"Standard and Contextual": "standardContextual",
	"Historical and Discretionary": "historicalDiscretional",
	All: "all",
} as const;

/** What w14:numSpacing writes for each spacing of numbers. */
const NUMBER_SPACINGS = {
	Default: "default",
	Proportional: "proportional",
	Tabular: "tabular",
} as const;

/** What w14:numForm writes for each form of numbers. */
const NUMBER_FORMS = { Default: "default", Lining: "lining", "Old-style": "oldStyle" } as const;

type Ligatures = keyof typeof LIGATURES;
type NumberSpacing = keyof typeof NUMBER_SPACINGS;
type NumberForms = keyof typeof NUMBER_FORMS;

export const LIGATURE_NAMES = Object.keys(LIGATURES) as readonly Ligatures[];
export const NUMBER_SPACING_NAMES = Object.keys(NUMBER_SPACINGS) as readonly NumberSpacing[];
export const NUMBER_FORM_NAMES = Object.keys(NUMBER_FORMS) as readonly NumberForms[];

/** The stylistic set of text that uses none, and the most that a font can have. */
export const NO_SET = "Default";
export const MOST_SETS = 20;

/** The OpenType features of text, by the names that text.typography takes. */
export interface Typography {
	/** The ligatures it has, or null for a mix that the dialog has no name for. */
	readonly ligatures: Ligatures | null;
	readonly numberSpacing: NumberSpacing;
	readonly numberForms: NumberForms;
	readonly stylisticSet: number | typeof NO_SET;
	readonly contextualAlternates: boolean;
}

/** The kinds of ligature that a value of w14:ligatures names, with the OpenType feature of each. */
const LIGATURE_FEATURES = [
	[/standard|all/i, "liga"],
	[/contextual|all/i, "clig"],
	[/historical|all/i, "hlig"],
	[/discretional|all/i, "dlig"],
] as const;

const SPACING_FEATURES = { Default: [], Proportional: ["pnum"], Tabular: ["tnum"] } as const;
const FORM_FEATURES = { Default: [], Lining: ["lnum"], "Old-style": ["onum"] } as const;

// Reading

/** What a property of Word 2010's writes, or "" for one that is left out. */
function writtenIn(properties: Properties, name: string): string {
	return properties.get(name)?.attributes["w14:val"] ?? "";
}

function nameOf<Name extends string>(
	written: Readonly<Record<Name, string>>,
	value: string,
): Name | undefined {
	return (Object.keys(written) as Name[]).find((name) => written[name] === value);
}

function ligaturesOf(properties: Properties): string {
	return writtenIn(properties, "w14:ligatures") || LIGATURES.None;
}

function stylisticSetOf(properties: Properties): Typography["stylisticSet"] {
	const set = findChild(properties.get("w14:stylisticSets"), "w14:styleSet");
	const number = numberAttribute(set, "w14:id", 0);
	return number >= 1 && number <= MOST_SETS ? number : NO_SET;
}

function hasAlternates(properties: Properties): boolean {
	const isSet = properties.has("w14:cntxtAlts");
	return isSet && !["0", "false"].includes(writtenIn(properties, "w14:cntxtAlts"));
}

/** The OpenType features that the character properties in force ask for. */
export function readTypography(properties: Properties): Typography {
	const spacing = writtenIn(properties, "w14:numSpacing");
	const form = writtenIn(properties, "w14:numForm");
	return {
		ligatures: nameOf(LIGATURES, ligaturesOf(properties)) ?? null,
		numberSpacing: nameOf(NUMBER_SPACINGS, spacing) ?? "Default",
		numberForms: nameOf(NUMBER_FORMS, form) ?? "Default",
		stylisticSet: stylisticSetOf(properties),
		contextualAlternates: hasAlternates(properties),
	};
}

/** The size in points from which text is kerned, or 0 where it is not. */
export function kernedFrom(properties: Properties): number {
	return numberAttribute(properties.get("w:kern"), "w:val", 0) / 2;
}

/** The features that join letters. Those that are spaced out join into no ligatures. */
function joiningFeatures(properties: Properties, spacing: number): string[] {
	if (spacing !== 0) return [];
	const joined = ligaturesOf(properties);
	return LIGATURE_FEATURES.flatMap(([kind, tag]) => (kind.test(joined) ? [tag] : []));
}

/** The tags of the OpenType features that text is drawn with, such as "kern liga", or "" for none. */
export function featuresOf(
	properties: Properties,
	{ size, spacing }: { readonly size: number; readonly spacing: number },
): string {
	const { numberSpacing, numberForms, stylisticSet, contextualAlternates } =
		readTypography(properties);
	const from = kernedFrom(properties);
	return [
		...(from > 0 && size >= from ? ["kern"] : []),
		...joiningFeatures(properties, spacing),
		...SPACING_FEATURES[numberSpacing],
		...FORM_FEATURES[numberForms],
		...(stylisticSet === NO_SET ? [] : [`ss${String(stylisticSet).padStart(2, "0")}`]),
		...(contextualAlternates ? ["calt"] : []),
	].join(" ");
}

// Writing

function setsElement(set: Typography["stylisticSet"]): XmlElement {
	const sets = set === NO_SET ? [] : [element("w14:styleSet", { "w14:id": set })];
	return element("w14:stylisticSets", {}, sets);
}

/** Some of the features, each left out or undefined where it stays as it is. */
type GivenTypography = { readonly [Name in keyof Typography]?: Typography[Name] | undefined };

/** The properties that give text those of its OpenType features that are given. */
export function typographyElements(given: GivenTypography): XmlElement[] {
	const { ligatures, numberSpacing, numberForms, stylisticSet, contextualAlternates } = given;
	const written = [
		["w14:ligatures", ligatures && LIGATURES[ligatures]],
		["w14:numForm", numberForms && NUMBER_FORMS[numberForms]],
		["w14:numSpacing", numberSpacing && NUMBER_SPACINGS[numberSpacing]],
		[
			"w14:cntxtAlts",
			contextualAlternates === undefined ? undefined : Number(contextualAlternates),
		],
	] as const;
	return [
		...written.flatMap(([name, value]) =>
			value === undefined || value === null ? [] : [element(name, { "w14:val": value })],
		),
		...(stylisticSet === undefined ? [] : [setsElement(stylisticSet)]),
	];
}
