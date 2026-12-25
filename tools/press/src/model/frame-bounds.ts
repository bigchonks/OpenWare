import { type TurnedFrame, turnedPoint } from "../shared/turned-point.ts";

/** An upright area of a page. */
export type Bounds = Omit<TurnedFrame, "rotation">;

/** The upright frame around one that is turned about its middle. */
export function frameBounds({ left, top, width, height, rotation }: TurnedFrame): Bounds {
	const corners = [
		turnedPoint({ x: width, y: height }, rotation),
		turnedPoint({ x: width, y: -height }, rotation),
	];
	const across = Math.max(...corners.map(({ x }) => Math.abs(x)));
	const down = Math.max(...corners.map(({ y }) => Math.abs(y)));
	return {
		left: left + (width - across) / 2,
		top: top + (height - down) / 2,
		width: across,
		height: down,
	};
}

/** The smallest area that holds others. */
export function boundsAround(areas: readonly Bounds[]): Bounds {
	const left = Math.min(...areas.map((area) => area.left));
	const top = Math.min(...areas.map((area) => area.top));
	return {
		left,
		top,
		width: Math.max(...areas.map((area) => area.left + area.width)) - left,
		height: Math.max(...areas.map((area) => area.top + area.height)) - top,
	};
}
