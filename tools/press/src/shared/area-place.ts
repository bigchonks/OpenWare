import type { JSX } from "solid-js";
import { points } from "./points.ts";
import { turnStyle } from "./turn-style.ts";

/** An area of a page, in points, turned with the text it is in. */
interface Area {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	readonly turn?: Parameters<typeof turnStyle>[0];
}

/** Where an area of a page is drawn on it, as CSS properties. */
export function areaPlace(area: Area): JSX.CSSProperties {
	return {
		left: points(area.left),
		top: points(area.top),
		width: points(area.width),
		height: points(area.height),
		...turnStyle(area.turn, area),
	};
}
