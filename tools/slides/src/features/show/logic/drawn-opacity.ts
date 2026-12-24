/** An effect on an object, and how far the show has played it. */
interface PlayedEffect {
	readonly isEntrance: boolean;
	readonly isExit: boolean;
	/** Whether the object fades in or out by it, rather than at once. */
	readonly fades: boolean;
	/** When it starts after its step does, and how long it lasts, in seconds. */
	readonly start: number;
	readonly duration: number;
	/** The time since its step started, or null while that has not. */
	readonly elapsed: number | null;
}

/** The share of an effect that has played, from 0 to 1. */
function shareOf({ duration }: PlayedEffect, time: number): number {
	return duration === 0 ? 1 : Math.min(1, time / duration);
}

/** How opaque an effect leaves an object that was drawn at `before`. */
function opacityAfter(before: number, effect: PlayedEffect): number {
	const { isEntrance, isExit, fades, start, elapsed } = effect;
	if (elapsed === null || elapsed < start) return before;
	const share = shareOf(effect, elapsed - start);
	if (isEntrance) return fades ? share : 1;
	if (!isExit) return before;
	return fades ? 1 - share : Number(share < 1);
}

/** How opaque the show draws an object with these effects, in the order they play, from 0 to 1. One whose first effect is an entrance is hidden until then. */
export function drawnOpacity(effects: readonly PlayedEffect[]): number {
	const first = effects.find(({ isEntrance, isExit }) => isEntrance || isExit);
	return effects.reduce(opacityAfter, first?.isEntrance ? 0 : 1);
}
