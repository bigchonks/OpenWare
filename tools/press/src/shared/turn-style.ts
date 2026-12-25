import type { JSX } from "solid-js";
import { points } from "./points.ts";

/** Turns an element whose corner is at a place of the page about a point of the page, as CSS properties. */
export function turnStyle(
	turn: { readonly degrees: number; readonly x: number; readonly y: number } | undefined,
	corner: { readonly left: number; readonly top: number } = { left: 0, top: 0 },
): JSX.CSSProperties {
	if (turn === undefined) return {};
	return {
		transform: `rotate(${turn.degrees}deg)`,
		"transform-origin": `${points(turn.x - corner.left)} ${points(turn.y - corner.top)}`,
	};
}
