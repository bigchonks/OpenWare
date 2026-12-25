import { createSignal } from "solid-js";

/** Whether Format Painter is on: once for the next text or object alone, or locked for all until it is turned off. */
export type PainterMode = "off" | "once" | "locked";

const [painter, setPainter] = createSignal<PainterMode>("off");

export { painter, setPainter };

/** Whether the pointer is still selecting, so that the painter waits for the button to be let go. */
let isHeld = false;
/** Whether something was selected since the painter was held. */
let isWaiting = false;

/** Turns the painter off, unused. */
export function endPainter(): void {
	setPainter("off");
	isHeld = false;
	isWaiting = false;
}

/** Has the painter wait while the pointer selects, as each move of a drag selects anew. */
export function holdPainter(): void {
	isHeld = true;
	isWaiting = false;
}

/** Lets the painter go on. Tells whether something was selected while it waited. */
export function releasePainter(): boolean {
	const wasSelected = isHeld && isWaiting;
	isHeld = false;
	isWaiting = false;
	return wasSelected;
}

/** Whether what has just been selected takes the formatting now: not while the painter is off or held. */
export function paintsNow(): boolean {
	isWaiting = isHeld;
	return painter() !== "off" && !isHeld;
}
