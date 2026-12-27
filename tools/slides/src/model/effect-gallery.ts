import { type EffectPart, reversedParts, writePart } from "./effect-parts.ts";
import { EMPHASIS_EFFECTS, EMPHASIS_MENU_LENGTH, type EmphasisEffect } from "./emphasis-effects.ts";
import { type EffectGroup, REVEAL_EFFECTS, type RevealEffect } from "./reveal-effects.ts";
import { element, elementsNamed, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** The classes of effects as commands name them. */
export const EFFECT_CLASSES = ["entrance", "emphasis", "exit"] as const;

export type EffectClass = (typeof EFFECT_CLASSES)[number];

/** The classes as presetClass names them. */
export const PRESET_CLASSES: Readonly<Record<EffectClass, string>> = {
	entrance: "entr",
	emphasis: "emph",
	exit: "exit",
};

/** An effect that the Animations menu and its dialogs offer. */
export interface GalleryEffect {
	readonly class: EffectClass;
	readonly name: string;
	/** Where its dialog lists it, or null for one that the dialog lists by its options. */
	readonly group: EffectGroup | null;
	/** The lists of its options, one of each of which is chosen. */
	readonly options: readonly (readonly string[])[];
	/** The options it has at first. */
	readonly usual: readonly string[];
	/** Whether it changes the text of an object alone. */
	readonly isForText: boolean;
	/** Whether the letters of the text play it one after another. */
	readonly isByLetter: boolean;
	/** What a file writes for it with some of its options. */
	preset(chosen: readonly string[]): Preset;
}

interface Preset {
	readonly presetId: number;
	readonly presetSubtype: number;
	readonly parts: readonly EffectPart[];
}

/** An entrance, or the exit that is the same effect backwards. */
function revealEffect(effect: RevealEffect, side: "entrance" | "exit"): GalleryEffect {
	const lists = effect.options.map((list) => list.map((option) => option[side]));
	return {
		class: side,
		name: effect[side],
		group: effect.group,
		options: lists,
		usual: lists.flatMap((list) => list.slice(0, 1)),
		isForText: false,
		isByLetter: false,
		preset(chosen) {
			const options = effect.options.flatMap((list) =>
				list.filter((option) => chosen.includes(option[side])),
			);
			const parts = effect.parts(new Set(options.map(({ entrance }) => entrance)));
			const number = side === "entrance" ? "subtype" : "exitSubtype";
			return {
				presetId: options.find(({ presetId }) => presetId)?.presetId ?? effect.presetId,
				presetSubtype: options.reduce((sum, option) => sum + option[number], 0),
				parts: side === "entrance" ? parts : reversedParts(parts),
			};
		},
	};
}

function emphasisEffect(effect: EmphasisEffect): GalleryEffect {
	return {
		...effect,
		class: "emphasis",
		isByLetter: effect.isByLetter ?? false,
		preset: (chosen) => ({
			presetId: effect.presetId,
			presetSubtype: 0,
			parts: effect.parts(new Set(chosen)),
		}),
	};
}

/** Every effect that Slides offers. */
const GALLERY: readonly GalleryEffect[] = [
	...REVEAL_EFFECTS.map((effect) => revealEffect(effect, "entrance")),
	...EMPHASIS_EFFECTS.map(emphasisEffect),
	...REVEAL_EFFECTS.map((effect) => revealEffect(effect, "exit")),
];

/** The numbers of the presets of the Entrance and Exit menus, in order. */
const REVEAL_MENU = [1, 10, 2, 42, 16, 22, 6, 21, 14, 31, 53, 45, 26];

/** The effects that the menu of a class lists, in its order. */
export function menuEffects(kind: EffectClass): GalleryEffect[] {
	const effects = GALLERY.filter((effect) => effect.class === kind);
	if (kind === "emphasis") return effects.slice(0, EMPHASIS_MENU_LENGTH);
	return REVEAL_MENU.flatMap((id) => {
		const at = REVEAL_EFFECTS.findIndex(({ presetId }) => presetId === id);
		return effects.slice(at, at + 1);
	});
}

/** An effect with the options it starts with. */
export interface EffectChoice {
	readonly name: string;
	readonly effect: GalleryEffect;
	readonly chosen: readonly string[];
}

/** The choice of an effect without a group for each option of its last list, such as Circle for Shape. */
function choicesByOption(effect: GalleryEffect): (EffectChoice & { group: EffectGroup })[] {
	const names = effect.options.at(-1) ?? [];
	return names.map((name) => ({
		name,
		effect,
		chosen: [...effect.usual.slice(0, -1), name],
		group: effect.name.startsWith("Float") ? "Moderate" : "Basic",
	}));
}

/** What the dialog of a class lists in each group, by name. */
export function dialogChoices(
	kind: EffectClass,
): (EffectChoice & { readonly group: EffectGroup })[] {
	return GALLERY.filter((effect) => effect.class === kind)
		.flatMap((effect) => {
			const { name, group, usual } = effect;
			return group === null ? choicesByOption(effect) : [{ name, effect, chosen: usual, group }];
		})
		.sort((one, other) => one.name.localeCompare(other.name, "en"));
}

/** The effect of a class that its menu or its dialog calls `name`, or undefined when neither has one. */
export function namedEffect(kind: EffectClass, name: string): EffectChoice | undefined {
	const effect = GALLERY.find((each) => each.class === kind && each.name === name);
	if (effect !== undefined) return { name, effect, chosen: effect.usual };
	return dialogChoices(kind).find((choice) => choice.name === name);
}

/** Every way to choose one option of each list. */
function combinations(lists: GalleryEffect["options"]): string[][] {
	return lists.reduce<string[][]>(
		(before, list) => before.flatMap((chosen) => list.map((option) => [...chosen, option])),
		[[]],
	);
}

/** What tells the options of an emphasis effect, which has no variants by number: how far it turns or scales, or the colour or opacity it gives. */
function amountOf(effect: XmlElement): string {
	const [turn] = elementsNamed(effect, "p:animRot");
	const [scale] = elementsNamed(effect, "p:animScale");
	const colour = elementsNamed(effect, "p:animClr").map((each) => findChild(each, "p:to"))[0];
	const [opacity] = elementsNamed(effect, "p:set")
		.map((each) => findChild(each, "p:to/p:strVal"))
		.map((value) => value?.attributes.val);
	const { x, y } = findChild(scale, "p:by")?.attributes ?? {};
	const scheme = findChild(colour, "a:schemeClr")?.attributes.val;
	return [turn?.attributes.by, x, y, scheme, turn || scale || colour ? "" : opacity].join(" ");
}

/** What tells one set of options of an effect from the others in a file. */
function signatureOf(kind: string, node: XmlElement): string {
	const numbers = [numberAttribute(node, "presetID", 0), numberAttribute(node, "presetSubtype", 0)];
	return [...numbers, kind === PRESET_CLASSES.emphasis ? amountOf(node) : ""].join(" ");
}

/** A choice of options as it is found in a file. */
interface KnownPreset {
	readonly effect: GalleryEffect;
	readonly chosen: readonly string[];
}

/** The signatures of every effect with each of its choices of options, by class. */
function knownPresets(): ReadonlyMap<string, KnownPreset> {
	const target = element("p:tgtEl");
	return new Map(
		GALLERY.flatMap((effect) =>
			combinations(effect.options).map((chosen) => {
				const { presetId, presetSubtype, parts } = effect.preset(chosen);
				const node = element("p:cTn", { presetID: presetId, presetSubtype }, [
					...parts.map((part) => writePart(part, target, effect.class === "entrance")),
				]);
				const kind = PRESET_CLASSES[effect.class];
				return [`${kind} ${signatureOf(kind, node)}`, { effect, chosen }] as const;
			}),
		),
	);
}

/** The signatures, once they are needed. */
let presets: ReadonlyMap<string, KnownPreset> | undefined;

/** The effect that a file's p:cTn holds, with the options it has: none where they are not among those that Slides offers. Undefined for an effect that it does not offer. */
export function readPreset(node: XmlElement): KnownPreset | undefined {
	presets ??= knownPresets();
	const kind = node.attributes.presetClass ?? "";
	const known = presets.get(`${kind} ${signatureOf(kind, node)}`);
	if (known !== undefined) return known;
	const id = numberAttribute(node, "presetID", 0);
	const effect = GALLERY.find(
		(each) =>
			PRESET_CLASSES[each.class] === kind &&
			combinations(each.options).some((chosen) => each.preset(chosen).presetId === id),
	);
	return effect && { effect, chosen: [] };
}
