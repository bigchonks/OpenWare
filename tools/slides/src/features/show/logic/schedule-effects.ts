/** When an effect starts, as its slide gives it: seconds of delay and duration, and the id of the object whose click starts it, if one does. */
interface Timed {
	readonly start: "click" | "with" | "after";
	readonly delay: number;
	readonly duration: number;
	readonly trigger: string | null;
}

/** An effect with the part of the show it plays in. */
export type Scheduled<Effect> = Effect & {
	/** The click step it plays in, from 1, or 0 for one that plays as the slide shows; null for one that a click on an object starts. */
	readonly step: number | null;
	/** How long after the start of its step it starts, in seconds. */
	readonly startsAt: number;
};

/** How far the effects of a step are laid out: where those that play together start, and where all so far have ended. */
interface Layout {
	readonly step: number;
	readonly from: number;
	readonly end: number;
}

const START: Layout = { step: 0, from: 0, end: 0 };

/** Where an effect starts, given how far those before it are laid out. */
function placeOf({ start }: Timed, before: Layout): Layout {
	if (start === "click") return { step: before.step + 1, from: 0, end: 0 };
	return start === "after" ? { ...before, from: before.end } : before;
}

/** Puts the effects of a slide in the click steps they play in. The effects that clicks on one object start play together. */
export function scheduleEffects<Effect extends Timed>(
	effects: readonly Effect[],
): Scheduled<Effect>[] {
	const layouts = new Map<string | null, Layout>();
	return effects.map((effect) => {
		const { trigger, delay, duration } = effect;
		const place = placeOf(effect, layouts.get(trigger) ?? START);
		const startsAt = place.from + delay;
		layouts.set(trigger, { ...place, end: Math.max(place.end, startsAt + duration) });
		return { ...effect, step: trigger === null ? place.step : null, startsAt };
	});
}
