import { createSignal } from "solid-js";

/** How many colours a colour menu keeps under Recent Colours. */
const MOST = 10;

/** The colours given by value or picked from the slide, each #RRGGBB, the latest first. */
const [recentColours, setRecentColours] = createSignal<readonly string[]>([]);

export { recentColours };

export function noteRecentColour(hex: string): void {
	setRecentColours((colours) =>
		[hex, ...colours.filter((colour) => colour !== hex)].slice(0, MOST),
	);
}

/** Forgets the colours, as a new session has none. */
export function clearRecentColours(): void {
	setRecentColours([]);
}
