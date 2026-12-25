import { turnAngle } from "../../../shared/turn-angle.ts";
import type { Point, TurnedFrame } from "../../../shared/turned-point.ts";

/** The angle of a point seen from the middle of a frame, in degrees clockwise from straight up. */
export function angleTo({ left, top, width, height }: TurnedFrame, { x, y }: Point): number {
	const across = x - left - width / 2;
	const up = top + height / 2 - y;
	return turnAngle((Math.atan2(across, up) * 180) / Math.PI);
}
