/** How far a finger may slip, in pixels, and still tap rather than drag. */
const SLIP = 8;
/** How near a finger has to come, in pixels, to what it grabs, such as a point of an envelope. */
const FINGER_REACH = 20;

/** What a drag does while it lasts and when it ends. */
interface Drag {
	/** Runs for each move, for a finger once it has moved far enough to be dragging. */
	during?: (move: PointerEvent) => void;
	/** Runs where the pointer is let go; a finger that only tapped lets go where it pressed, with the press itself. */
	drop?: (up: PointerEvent) => void;
	/** Runs instead of `drop` when the drag comes to nothing, as when the page scrolls under the finger. */
	abandon?: () => void;
	/** Whether a finger drags sideways only, as moving it up or down scrolls the tracks. */
	sideways?: boolean;
}

/** Whether a finger, rather than a mouse or a pen, made `event`. */
export const isFinger = (event: PointerEvent) => event.pointerType === "touch";

/** How near `event` has to come, in pixels, to what it grabs: `reach` for a mouse, and more for a finger. */
export const grabReach = (event: PointerEvent, reach: number) =>
	isFinger(event) ? Math.max(FINGER_REACH, reach) : reach;

const isSame = (one: PointerEvent, other: PointerEvent) => one.pointerId === other.pointerId;
const across = (down: PointerEvent, event: PointerEvent) => Math.abs(event.clientX - down.clientX);
const distance = (down: PointerEvent, event: PointerEvent) =>
	Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY);

/** Runs `abandon` when the finger that went `down` turns out to do something other than drag: a second one joins it, or a long press opens a menu. */
function watchFinger(down: PointerEvent, abandon: () => void, signal: AbortSignal): void {
	const join = (event: PointerEvent) => !isSame(down, event) && abandon();
	document.addEventListener("pointerdown", join, { signal });
	document.addEventListener("contextmenu", abandon, { signal });
}

/**
 * Follows the pointer that went `down` until it is let go. A finger may be about to do something
 * else, so its drag waits until it has moved, and comes to nothing once the browser scrolls with
 * it, a second finger joins it or a long press opens a menu. That second finger drags nothing.
 */
export function followDrag(down: PointerEvent, drag: Drag): void {
	if (isFinger(down) && !down.isPrimary) return;
	const listening = new AbortController();
	const { signal } = listening;
	const moved = drag.sideways ? across : distance;
	let dragging = !isFinger(down);
	const abandon = () => {
		listening.abort();
		drag.abandon?.();
	};
	const move = (event: PointerEvent) => {
		dragging ||= moved(down, event) > SLIP;
		if (dragging) drag.during?.(event);
	};
	const release = (event: PointerEvent) => {
		const tapped = !dragging && distance(down, event) <= SLIP;
		if (!dragging && !tapped) return abandon();
		listening.abort();
		drag.drop?.(tapped ? down : event);
	};
	const ofPointer = (run: (event: PointerEvent) => void) => (event: PointerEvent) =>
		isSame(down, event) && run(event);
	document.addEventListener("pointermove", ofPointer(move), { signal });
	document.addEventListener("pointerup", ofPointer(release), { signal });
	document.addEventListener("pointercancel", ofPointer(abandon), { signal });
	if (isFinger(down)) watchFinger(down, abandon, signal);
}
