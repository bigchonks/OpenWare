import { type EffectPreset, withEffect } from "../../model/animate-objects.ts";
import { choice, givenText } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { idOf } from "../../model/copy-objects.ts";
import { changeSlides, currentSlide, documentPackage } from "../../model/document.ts";
import { selectedObjects } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { readPart, withPart } from "../../model/package.ts";
import { t } from "../../text.ts";

/** The effects that Slides has so far, by class and by the names that animation.apply takes. */
const PRESETS: Readonly<Record<"entrance" | "exit", Readonly<Record<string, EffectPreset>>>> = {
	entrance: {
		Appear: { presetClass: "entr", presetId: 1, fade: 0 },
		Fade: { presetClass: "entr", presetId: 10, fade: 500 },
	},
	exit: {
		Disappear: { presetClass: "exit", presetId: 1, fade: 0 },
		Fade: { presetClass: "exit", presetId: 10, fade: 500 },
	},
};

/** The selected objects that can have effects: those of the slide itself, as one inside a group moves with the group. */
function animatedObjects(): DrawnObject[] {
	const onSlide = new Set(currentSlide()?.objects);
	return selectedObjects().filter((object) => onSlide.has(object));
}

/** The preset that the arguments of animation.apply name, or null for None. Throws when there is none. */
function givenPreset(args: Arguments): EffectPreset | null {
	const effect = givenText(args, "effect");
	const kind = choice(args, "class", { choices: ["entrance", "exit"], usual: undefined });
	if (effect === "None") return null;
	const presets = kind === undefined ? {} : PRESETS[kind];
	const preset = Object.hasOwn(presets, effect) ? presets[effect] : undefined;
	if (preset === undefined) throw new Error(t("problem.no-effect", { name: effect }));
	return preset;
}

function applyEffect(args: Arguments): void {
	const preset = givenPreset(args);
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const objects = animatedObjects().map((object) => ({
		id: idOf(object),
		isShape: object.source.name === "p:sp",
	}));
	const isUnchanged =
		preset === null && !slide.effects.some(({ target }) => objects.some(({ id }) => id === target));
	if (isUnchanged) return;
	const root = withEffect(readPart(pack, slide.path), objects, preset);
	changeSlides(withPart(pack, slide.path, root));
}

/** The class and preset of the effect that the first selected object has, which the Animations menu checks: "none" without one, undefined while nothing is selected. */
export function shownEffect(): { kind: string; fades: boolean } | "none" | undefined {
	const [object] = animatedObjects();
	if (object === undefined) return undefined;
	const id = idOf(object);
	return currentSlide()?.effects.find(({ target }) => target === id) ?? "none";
}

export const commands: Commands = {
	"animation.apply": { run: applyEffect, disabled: () => animatedObjects().length === 0 },
};
