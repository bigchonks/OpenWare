import { createSignal } from "solid-js";

/** How many colours Recent Colours holds, a row of the picker. */
const MOST_RECENT = 10;

/** The colours of the user's own that were used last, as #RRGGBB, the latest first. */
const [recentColours, setRecentColours] = createSignal<readonly string[]>([]);

export { recentColours };

/** Puts a colour first among those used last. */
export function rememberColour(colour: string): void {
	const hex = colour.toUpperCase();
	setRecentColours((recent) =>
		[hex, ...recent.filter((each) => each !== hex)].slice(0, MOST_RECENT),
	);
}

/** Starts with no colour used, as a new session does. */
export function forgetColours(): void {
	setRecentColours([]);
}
