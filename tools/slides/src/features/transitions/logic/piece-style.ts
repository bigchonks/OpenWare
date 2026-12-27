import type { Piece } from "./piece.ts";

/** The colours of a piece that shows no slide. They are the show's own, whatever the theme. */
const COLOURS: Readonly<Record<string, string>> = { black: "#000000", white: "#FFFFFF" };

/** The CSS that draws a piece. */
export function pieceStyle({ sheet, look }: Piece): Record<string, string | number | undefined> {
	const { path, isHollow, transform, origin, opacity, light, isOneSided, layer } = look;
	const rule = isHollow ? "evenodd, " : "";
	return {
		"background-color": COLOURS[sheet],
		"clip-path": path === undefined ? undefined : `path(${rule}"${path || "M0 0"}")`,
		transform,
		"transform-origin": origin,
		opacity,
		filter: light === undefined || light === 1 ? undefined : `brightness(${light})`,
		"backface-visibility": isOneSided ? "hidden" : undefined,
		"z-index": layer,
	};
}
