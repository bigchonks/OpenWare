import type { Effect } from "./effects.ts";

/** When effects start, as Start names it. */
export const START_NAMES = {
	click: "On Click",
	with: "With Previous",
	after: "After Previous",
} as const satisfies Readonly<Record<Effect["start"], string>>;
