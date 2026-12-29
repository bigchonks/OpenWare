import { isDrag } from "../shared/is-drag.ts";
import { listen } from "./listen.ts";

type Target = Parameters<typeof listen>[0];

/** What answers a press and the drag that it may start. */
export interface PressAnswers {
	press(event: MouseEvent): void;
	/** Answers every move, also while nothing is pressed. */
	follow(event: MouseEvent): void;
	release(event: MouseEvent): void;
	/** Gives the drag up, as when a second finger lands or the browser takes the finger over. */
	cancel(): void;
}

function placeOf({ clientX, clientY }: MouseEvent): { x: number; y: number } {
	return { x: clientX, y: clientY };
}

/** Whether an event comes from a finger or a pen, which scrolls what does not take hold of it. */
function isFinger({ pointerType }: PointerEvent): boolean {
	return pointerType === "touch" || pointerType === "pen";
}

/** Follows one finger from where it is put down. */
class FingerDrag {
	private readonly answers: PressAnswers;
	private readonly takes: (element: Element) => boolean;
	/** The press of a finger that has not moved far enough for a drag. */
	private resting: PointerEvent | null = null;
	/** The pointer id of the finger that drags. */
	private dragging: number | null = null;

	constructor(answers: PressAnswers, takes: (element: Element) => boolean) {
		this.answers = answers;
		this.takes = takes;
	}

	readonly press = (event: PointerEvent): void => {
		if (!isFinger(event) || !event.isPrimary) return;
		if (event.target instanceof Element && this.takes(event.target)) this.resting = event;
	};

	readonly giveUp = (): void => {
		this.resting = null;
		if (this.dragging === null) return;
		this.dragging = null;
		this.answers.cancel();
	};

	/** Gives a drag up as a second finger lands. */
	readonly landed = ({ isPrimary }: PointerEvent): void => {
		if (!isPrimary) this.giveUp();
	};

	readonly move = (event: PointerEvent): void => {
		const { resting } = this;
		if (resting !== null && isDrag(placeOf(resting), placeOf(event))) {
			this.resting = null;
			this.dragging = resting.pointerId;
			this.answers.press(resting);
		}
		if (this.dragging === event.pointerId) this.answers.follow(event);
	};

	readonly lift = (event: PointerEvent): void => {
		this.resting = null;
		if (this.dragging !== event.pointerId) return;
		this.dragging = null;
		this.answers.release(event);
	};
}

/**
 * Follows a finger that drags what it was put on, where `takes` tells that it takes hold of an
 * element. That element needs `touch-action: none`, or the browser scrolls instead. A tap is left to
 * the mouse events that browsers send after it, so the press is answered once the finger has moved.
 */
export function followFinger(
	target: Target,
	answers: PressAnswers,
	takes: (element: Element) => boolean,
): void {
	const drag = new FingerDrag(answers, takes);
	const page = () => document;
	listen(target, "pointerdown", drag.press);
	listen(page, "pointerdown", drag.landed);
	listen(page, "pointermove", drag.move);
	listen(page, "pointerup", drag.lift);
	listen(page, "pointercancel", drag.giveUp);
	// A long press has opened a menu, and lifting the finger after it drops nothing.
	listen(page, "contextmenu", drag.giveUp);
}

/** Follows presses on `target` and the drags they start, by a mouse and, where `takes` tells so, by a finger: without it anywhere on the target. */
export function followPress(
	target: Target,
	answers: PressAnswers,
	takes: (element: Element) => boolean = () => true,
): void {
	listen(target, "mousedown", answers.press);
	listen(
		() => document,
		"pointermove",
		(event) => {
			if (!isFinger(event)) answers.follow(event);
		},
	);
	listen(() => document, "mouseup", answers.release);
	followFinger(target, answers, takes);
}
