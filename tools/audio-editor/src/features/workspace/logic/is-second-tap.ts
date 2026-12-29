/** The longest time between the taps of a double tap, in milliseconds, and how far apart they may be, in pixels. */
const [MOST_BETWEEN, MOST_APART] = [400, 24];

/** Where and when a finger tapped, as its click says. */
export type Tap = Pick<MouseEvent, "clientX" | "clientY" | "timeStamp">;

/** Whether `tap` makes a double tap with the one `before` it. */
export function isSecondTap(before: Tap | undefined, tap: Tap): boolean {
	if (before === undefined) return false;
	const apart = Math.hypot(tap.clientX - before.clientX, tap.clientY - before.clientY);
	return tap.timeStamp - before.timeStamp <= MOST_BETWEEN && apart <= MOST_APART;
}
