import { TILE_PALETTE, type TileColours } from "./tile-palette.ts";

const encoder = new TextEncoder();

/** A stable 32-bit FNV-1a hash, so a project keeps its tile colour across releases and browsers. */
export function hashText(text: string): number {
	let hash = 0x811c9dc5;
	for (const unit of encoder.encode(text)) {
		hash ^= unit;
		hash = Math.imul(hash, 0x01000193) >>> 0;
	}
	return hash;
}

/** The hue of a project whose icon is drawn in another one than its hash gives. */
const DRAWN_IN: Record<string, string> = { "audio-editor": "magenta" };

/** The project's colours: of its icon's glow, and of its tile while it has no icon. */
export function tileColours(project: string): TileColours {
	const drawn = TILE_PALETTE.find((tile) => tile.hue === DRAWN_IN[project]);
	return (
		drawn ??
		TILE_PALETTE[hashText(project) % TILE_PALETTE.length] ??
		(TILE_PALETTE[0] as TileColours)
	);
}

/** Where the site serves the icon of a project (apps/shell/public/app-icons). */
export function iconPath(project: string): string {
	return `/app-icons/${encodeURIComponent(project)}.svg`;
}

/** Two letters for an app without an icon: the first letters of the first two words, else the first two letters. */
export function tileLetters(name: string): string {
	const words = name
		.trim()
		.split(/\s+/u)
		.map((word) => Array.from(word.replace(/[^\p{L}\p{N}]/gu, "")))
		.filter((chars) => chars.length > 0);
	const [first = [], second = []] = words;
	const letters = second.length > 0 ? [first[0], second[0]] : first.slice(0, 2);
	const [lead = "", tail = ""] = letters;
	return `${lead.toUpperCase()}${tail.toLowerCase()}`;
}
