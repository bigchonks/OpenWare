export interface TileColours {
	background: string;
	letters: string;
	border: string;
}

/** The website's app tile colours. app-tile.test.ts keeps them and the hash equal to the shell's. */
const TILE_PALETTE: readonly TileColours[] = [
	{ background: "#062247", letters: "#88bafc", border: "#236ac7" },
	{ background: "#1e0647", letters: "#b288fc", border: "#5f23c7" },
	{ background: "#470633", letters: "#fb74d3", border: "#a51d7c" },
	{ background: "#47060a", letters: "#fb747d", border: "#a51d26" },
	{ background: "#472006", letters: "#fbaa74", border: "#a5531d" },
	{ background: "#473806", letters: "#fbdc74", border: "#a5851d" },
	{ background: "#06471e", letters: "#74fba6", border: "#1da54f" },
	{ background: "#064742", letters: "#74fbf2", border: "#1da59c" },
];

/** The outline of the icons, as on the website. */
export const TILE_INK = "#1a1033";

/** The website's app icons, by file. */
const ICONS = import.meta.glob<string>("../../shell/public/app-icons/*.svg", {
	eager: true,
	import: "default",
	query: "?no-inline",
});

/** The address of an app's icon, or undefined for an app without one. */
export function iconOf(id: string): string | undefined {
	return ICONS[`../../shell/public/app-icons/${id}.svg`];
}

const encoder = new TextEncoder();

/** A stable 32-bit FNV-1a hash. */
export function hashText(text: string): number {
	let hash = 0x811c9dc5;
	for (const unit of encoder.encode(text)) {
		hash ^= unit;
		hash = Math.imul(hash, 0x01000193) >>> 0;
	}
	return hash;
}

/** Where an app's icon is drawn in another hue than its hash gives: magenta. */
const DRAWN_IN: Record<string, number> = { "audio-editor": 2 };

export function tileColours(id: string): TileColours {
	const drawn = TILE_PALETTE[DRAWN_IN[id] ?? -1];
	return (
		drawn ?? TILE_PALETTE[hashText(id) % TILE_PALETTE.length] ?? (TILE_PALETTE[0] as TileColours)
	);
}

/** The custom properties that colour an app's tile and board, or a miner's mark. */
export function tileStyle(id: string): Record<`--tile-${string}`, string> {
	const { background, letters, border } = tileColours(id);
	return { "--tile-bg": background, "--tile-letters": letters, "--tile-border": border };
}

/** Two letters for an app without an icon: the first letters of the first two words, else the first two letters. */
export function tileLetters(name: string): string {
	const words = name
		.trim()
		.split(/\s+/u)
		.map((word) => Array.from(word.replace(/[^\p{L}\p{N}]/gu, "")))
		.filter((chars) => chars.length > 0);
	const [first = [], second = []] = words;
	const [lead = "", tail = ""] = second.length > 0 ? [first[0], second[0]] : first.slice(0, 2);
	return `${lead.toUpperCase()}${tail.toLowerCase()}`;
}

/** A miner's mark: which of nine cells are filled, mirrored left to right, never empty. */
export function markCells(hotkey: string): boolean[] {
	const bits = hashText(hotkey) >>> 3;
	const filled = (index: number) => ((bits >>> index) & 1) === 1;
	const rows = [0, 1, 2].map((row) => {
		const side = filled(row * 2);
		return [side, filled(row * 2 + 1) || (row === 1 && (bits & 0b111111) === 0), side];
	});
	return rows.flat();
}
