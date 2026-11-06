export interface TileColours {
	hue: string;
	background: string;
	letters: string;
	border: string;
}

/** App tile colours, the same in both themes: a deep background, bright letters and a 1px inner border. */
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
