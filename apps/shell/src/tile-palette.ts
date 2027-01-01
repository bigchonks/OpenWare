export interface TileColours {
	hue: string;
	background: string;
	letters: string;
	border: string;
}

/** The outline of every app icon, and the letters of an app without one. */
export const TILE_INK = "#1a1033";

/** The colours of the tags on the icons of unfinished apps. */
export const STAGE_COLOURS = { Alpha: "#ffb02e", Beta: "#5fd4ff" } as const;

/** The hues of apps, the same in both themes: a deep, a bright and a middle tone of each. */
export const TILE_PALETTE: readonly TileColours[] = [
	{ hue: "blue", background: "#062247", letters: "#88bafc", border: "#236ac7" },
	{ hue: "violet", background: "#1e0647", letters: "#b288fc", border: "#5f23c7" },
	{ hue: "magenta", background: "#470633", letters: "#fb74d3", border: "#a51d7c" },
	{ hue: "red", background: "#47060a", letters: "#fb747d", border: "#a51d26" },
	{ hue: "orange", background: "#472006", letters: "#fbaa74", border: "#a5531d" },
	{ hue: "yellow", background: "#473806", letters: "#fbdc74", border: "#a5851d" },
	{ hue: "green", background: "#06471e", letters: "#74fba6", border: "#1da54f" },
	{ hue: "teal", background: "#064742", letters: "#74fbf2", border: "#1da59c" },
];
