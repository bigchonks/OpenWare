import {
	type EffectClass,
	type GalleryEffect,
	PRESET_CLASSES,
	readPreset,
} from "./effect-gallery.ts";
import type { Effect } from "./effects.ts";
import { type Scheduled, scheduleEffects } from "./schedule-effects.ts";

/** An effect that one choice gave an object, which in the file can be several: one for each paragraph of its text. */
export interface SlideEffect {
	/** The id of the object it is on. */
	readonly target: string;
	readonly class: EffectClass | "path";
	/** The effect of the menus and dialogs that it is, or undefined for one that they do not have. */
	readonly effect: GalleryEffect | undefined;
	/** The options it has. */
	readonly chosen: readonly string[];
	/** The first of its parts, which tells when it plays. */
	readonly first: Scheduled<Effect>;
}

/** The classes by what presetClass names them. */
const CLASSES: ReadonlyMap<string, SlideEffect["class"]> = new Map([
	[PRESET_CLASSES.entrance, "entrance"],
	[PRESET_CLASSES.emphasis, "emphasis"],
	[PRESET_CLASSES.exit, "exit"],
	["path", "path"],
]);

/** Whether an effect goes on with the one before it, as the next paragraph of the same text. */
function goesOn(effect: Effect, before: Effect | undefined): boolean {
	if (before === undefined || effect.paragraphs === null) return false;
	const { target, kind, presetId, group, trigger } = before;
	return (
		(before.paragraphs !== null || before.isBehindText) &&
		effect.target === target &&
		effect.kind === kind &&
		effect.presetId === presetId &&
		effect.group === group &&
		effect.trigger === trigger
	);
}

/** The effects of a slide's animation, in the order they play. */
export function slideEffects(effects: readonly Effect[]): SlideEffect[] {
	return scheduleEffects(effects).flatMap((first, index, all) => {
		const kind = CLASSES.get(first.kind);
		if (kind === undefined || goesOn(first, all[index - 1])) return [];
		const preset = readPreset(first.source);
		const { effect, chosen = [] } = preset ?? {};
		return [{ target: first.target, class: kind, effect, chosen, first }];
	});
}
