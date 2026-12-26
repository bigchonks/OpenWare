import { cssColour } from "./css-colour.ts";

/** What paints a fill or line of an SVG: its gradient, which the SVG holds as `id`, its colour or nothing. */
export function svgPaint(
	{ gradient, colour }: { gradient: object | null; colour: Parameters<typeof cssColour>[0] | null },
	id: string,
): string {
	if (gradient !== null) return `url(#${id})`;
	return colour === null ? "none" : cssColour(colour);
}
