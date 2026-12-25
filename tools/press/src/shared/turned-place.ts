import type { JSX } from "solid-js";
import { points } from "./points.ts";
import type { TurnedFrame } from "./turned-point.ts";

/** Where the frame of an object is drawn on its page, turned about its middle, as CSS properties. */
export function turnedPlace(frame: TurnedFrame): JSX.CSSProperties {
	return {
		left: points(frame.left),
		top: points(frame.top),
		width: points(frame.width),
		height: points(frame.height),
		rotate: `${frame.rotation}deg`,
	};
}
