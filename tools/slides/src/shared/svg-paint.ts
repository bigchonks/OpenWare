import { cssColour } from "./css-colour.ts";

/** What a fill or line is painted with. */
interface Paint {
	readonly gradient: object | null;
	/** What it repeats, for a fill that repeats something. */
	readonly tile?: object | null;
	readonly colour: Parameters<typeof cssColour>[0] | null;
}

/** What paints a fill or line of an SVG: its gradient or tile, which the SVG holds as `id`, its colour or nothing. */
export function svgPaint({ gradient, tile = null, colour }: Paint, id: string): string {
	if (gradient !== null || tile !== null) return `url(#${id})`;
	return colour === null ? "none" : cssColour(colour);
}
