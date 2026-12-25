import { type TurnedFrame, turnedPoint } from "../../../shared/turned-point.ts";

/** The upright frame around one that is turned about its middle. */
export function frameBounds({
	left,
	top,
	width,
	height,
	rotation,
}: TurnedFrame): Omit<TurnedFrame, "rotation"> {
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
