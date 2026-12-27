import {
	type Behaviour,
	type ColouredPart,
	type ColourTarget,
	endOf,
} from "./effect-behaviours.ts";
import type { FormulaScope } from "./effect-formula.ts";
import type { Effect } from "./effects.ts";
import { pointAlong } from "./motion-path.ts";

/** An effect, and how long ago it started, in seconds, or null while it has not. */
export interface PlayedEffect {
	readonly effect: Effect;
	readonly time: number | null;
}

/** A colour that an effect gives to a part of an object, and how much of it, from 0 to 1. */
export interface ColourChange extends ColourTarget {
	readonly part: ColouredPart;
	readonly share: number;
}

/** What shows of an object through a filter such as wipe(down), from 0 to 1. */
interface Reveal {
	readonly filter: string;
	readonly share: number;
}

/** How effects draw an object, or a part of it, at a moment. */
export interface Look {
	readonly opacity: number;
	/** How far it is from its place, in points. */
	readonly moveX: number;
	readonly moveY: number;
	readonly scaleX: number;
	readonly scaleY: number;
	/** How far it is turned from how it lies, in degrees clockwise. */
	readonly turn: number;
	/** What shows of it, or null when all does. */
	readonly reveal: Reveal | null;
	readonly colours: readonly ColourChange[];
	readonly isBold: boolean;
	readonly isUnderlined: boolean;
}

/** An object as it is without effects. */
const PLAIN_LOOK: Look = {
	opacity: 1,
	moveX: 0,
	moveY: 0,
	scaleX: 1,
	scaleY: 1,
	turn: 0,
	reveal: null,
	colours: [],
	isBold: false,
	isUnderlined: false,
};
const HIDDEN_LOOK: Look = { ...PLAIN_LOOK, opacity: 0 };

/** Where an object is on a slide, and the size of the slide, in points. */
export interface Stage {
	readonly object: {
		readonly left: number;
		readonly top: number;
		readonly width: number;
		readonly height: number;
	};
	readonly slide: { readonly width: number; readonly height: number };
}

/** The time that rounding may leave of a behaviour at its end, in seconds. */
const ROUNDING = 1e-9;

/** How far a behaviour has come at a share of its time, as it gets faster at first and slower at last. */
function easedShare(share: number, { accelerates, decelerates }: Behaviour): number {
	const [up, down] = [accelerates, Math.min(decelerates, 1 - accelerates)];
	const speed = 1 / (1 - up / 2 - down / 2);
	if (share < up) return (speed * share ** 2) / (2 * up);
	if (share > 1 - down) return 1 - (speed * (1 - share) ** 2) / (2 * down);
	return speed * (share - up / 2);
}

/** How far a behaviour has come `time` seconds into its effect, from 0 to 1, or null while it does nothing. */
function progressOf(behaviour: Behaviour, time: number): number | null {
	const { delay, duration, returns, holds } = behaviour;
	if (time < delay) return null;
	if (time >= endOf(behaviour) - ROUNDING) return holds ? Number(!returns) : null;
	const run = ((time - delay) / duration) % (returns ? 2 : 1);
	return easedShare(run > 1 ? 2 - run : run, behaviour);
}

/** The value at `at` between pairs of a place and a value, or `at` itself without any. */
function valueBetween(pairs: readonly (readonly [number, number])[], at: number): number {
	const next = pairs.findIndex(([place]) => place >= at);
	const after = pairs[next] ?? pairs.at(-1);
	const before = pairs[next - 1] ?? after;
	if (before === undefined || after === undefined) return at;
	const length = after[0] - before[0];
	const share = length === 0 ? 1 : (at - before[0]) / length;
	return before[1] + (after[1] - before[1]) * Math.min(1, share);
}

type ValueBehaviour = Extract<Behaviour, { kind: "value" }>;

/** The value of a p:anim at a share of its way, or undefined where its file gives none. */
function animatedValue({ keys }: ValueBehaviour, share: number, scope: FormulaScope) {
	const values = keys.map(({ at, value }) => [at, value({ ...scope, $: share })] as const);
	const value = valueBetween(values, share);
	// The formula of a key goes on up to the last key, whose own has nothing after it.
	const key = keys.slice(0, -1).findLast(({ at }) => at <= share);
	const shown = key?.formula?.({ ...scope, $: value }) ?? value;
	return keys.length > 0 && Number.isFinite(shown) ? shown : undefined;
}

/** What each attribute of a p:anim changes of the look, given its value. Places and sizes are shares of the slide. */
const VALUES: Readonly<Record<string, (value: number, stage: Stage) => Partial<Look>>> = {
	ppt_x: (value, { object, slide }) => ({
		moveX: value * slide.width - object.left - object.width / 2,
	}),
	ppt_y: (value, { object, slide }) => ({
		moveY: value * slide.height - object.top - object.height / 2,
	}),
	ppt_w: (value, { object, slide }) => ({
		scaleX: object.width === 0 ? 1 : (value * slide.width) / object.width,
	}),
	ppt_h: (value, { object, slide }) => ({
		scaleY: object.height === 0 ? 1 : (value * slide.height) / object.height,
	}),
	r: (value) => ({ turn: value }),
	ppt_r: (value) => ({ turn: value }),
	"style.rotation": (value) => ({ turn: value }),
	"style.opacity": (value) => ({ opacity: Math.min(1, Math.max(0, value)) }),
};

/** What setting an attribute to a value changes of the look. */
function setLook(attribute: string, value: string): Partial<Look> {
	const opacity = Number.parseFloat(value);
	if (attribute === "style.opacity" && opacity >= 0 && opacity <= 1) return { opacity };
	if (attribute === "style.fontWeight") return { isBold: value === "bold" };
	if (attribute === "style.textDecorationUnderline") return { isUnderlined: value === "true" };
	return {};
}

function scopeOf({ object, slide }: Stage): FormulaScope {
	return {
		ppt_x: (object.left + object.width / 2) / slide.width,
		ppt_y: (object.top + object.height / 2) / slide.height,
		ppt_w: object.width / slide.width,
		ppt_h: object.height / slide.height,
	};
}

/** The look that a filter leaves when it has come as far as `share`. */
function filteredLook(
	look: Look,
	{ filter, isIn, strength }: Extract<Behaviour, { kind: "filter" }>,
	share: number,
): Look {
	const applied = valueBetween(strength, share);
	const shown = isIn ? applied : 1 - applied;
	if (filter === "fade") return { ...look, opacity: look.opacity * shown };
	// The filter named image goes with a p:set of the opacity, which does what it asks for.
	return filter === "image" || shown >= 1 ? look : { ...look, reveal: { filter, share: shown } };
}

/** The look of an object after a behaviour has come as far as `share`. */
function changedLook(look: Look, behaviour: Behaviour, share: number, stage: Stage): Look {
	const between = (from: number, to: number) => from + (to - from) * share;
	switch (behaviour.kind) {
		case "filter":
			return filteredLook(look, behaviour, share);
		case "value": {
			const value = animatedValue(behaviour, share, scopeOf(stage));
			return value === undefined
				? look
				: { ...look, ...VALUES[behaviour.attribute]?.(value, stage) };
		}
		case "scale": {
			const { from, to } = behaviour;
			return {
				...look,
				scaleX: look.scaleX * between(from.x, to.x),
				scaleY: look.scaleY * between(from.y, to.y),
			};
		}
		case "turn":
			return { ...look, turn: look.turn + between(behaviour.from, behaviour.to) };
		case "move": {
			const { x, y } = pointAlong(behaviour.points, share);
			return {
				...look,
				moveX: look.moveX + x * stage.slide.width,
				moveY: look.moveY + y * stage.slide.height,
			};
		}
		case "colour": {
			const { part, to, shift } = behaviour;
			return { ...look, colours: [...look.colours, { part, to, shift, share }] };
		}
		default:
			return { ...look, ...setLook(behaviour.attribute, behaviour.value) };
	}
}

/** The look that an effect leaves of an object that was drawn as `before`. */
function lookAfter(before: Look, { effect, time }: PlayedEffect, stage: Stage): Look {
	if (time === null || time < 0) return before;
	const { kind, behaviours, duration } = effect;
	if (kind === "exit" && time >= duration - ROUNDING) return HIDDEN_LOOK;
	const start = kind === "entr" ? PLAIN_LOOK : before;
	return behaviours.reduce((look, behaviour) => {
		const share = progressOf(behaviour, time);
		return share === null ? look : changedLook(look, behaviour, share, stage);
	}, start);
}

/** How an object, or a part of it, is drawn with these effects, in the order they play. One whose first effect to show or hide it is an entrance is hidden until then. */
export function lookWith(effects: readonly PlayedEffect[], stage: Stage): Look {
	const first = effects.find(({ effect }) => effect.kind === "entr" || effect.kind === "exit");
	const start = first?.effect.kind === "entr" ? HIDDEN_LOOK : PLAIN_LOOK;
	return effects.reduce((look, played) => lookAfter(look, played, stage), start);
}
