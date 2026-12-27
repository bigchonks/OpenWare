import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import type { TurnedFrame } from "../shared/turned-point.ts";
import type { Arguments } from "./command.ts";
import { runCommand } from "./command-actions.ts";
import type { PageArea, PagePoint } from "./hit-test.ts";
import { nearPage, type Point } from "./page-arguments.ts";
import type { PointerDrag } from "./pointer-drag.ts";
import { drawingLayout } from "./shown-layout.ts";

/** What a drag under way shows: where letting go would put the objects, and what they snap to. */
export interface DragPreview {
	/** The place of the page it is over, from 0. */
	readonly page: number;
	readonly frames: readonly TurnedFrame[];
	/** The guide across the page and the one down it, or undefined for an axis that snaps to none. */
	readonly across: number | undefined;
	readonly down: number | undefined;
	/** Where in the text an object in line would go. */
	readonly caret: PageArea | undefined;
}

const [preview, setPreview] = createSignal<DragPreview | null>(null);

export { preview };

/** What a drag shows that does no more than give objects other frames. */
export function framesPreview(page: number, frames: readonly TurnedFrame[]): DragPreview {
	return { page, frames, across: undefined, down: undefined, caret: undefined };
}

/** How far the pointer moves, in CSS pixels, before a press on an object is a drag. */
const DRAG_DISTANCE = 4;

export function heldKeys(event: MouseEvent) {
	return { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey };
}

/** The coordinates of a point as a command takes them. */
export function givenPoint({ page, x, y }: PagePoint): Point {
	const { width = 0, height = 0 } = drawingLayout().pages[page] ?? {};
	return { x: nearPage(x, width), y: nearPage(y, height) };
}

/** What a drag that runs a command needs. */
interface CommandDrag {
	readonly session: HeadlessSession;
	readonly command: string;
	/** The press that it starts with. */
	readonly pressed: MouseEvent;
	/** The command's arguments once the pointer is at a point, or undefined where that is no place for it. */
	argumentsAt(point: PagePoint, event: MouseEvent): Arguments | undefined;
	show(args: Arguments): DragPreview | null;
	/** Runs before the command, such as what puts the cursor where that acts. */
	prepare?(): Promise<void>;
}

/** A drag that shows what a command would do until the button is let go, and then runs it. */
export function commandDrag(drag: CommandDrag): PointerDrag {
	const { session, command, pressed } = drag;
	let args: Arguments | undefined;
	return {
		move(point, event) {
			const away = Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY);
			if (args === undefined && away < DRAG_DISTANCE) return;
			args = drag.argumentsAt(point, event) ?? args;
			if (args !== undefined) setPreview(drag.show(args));
		},
		drop() {
			setPreview(null);
			if (args === undefined) return false;
			void drag.prepare?.();
			void runCommand(session, command, args);
			return true;
		},
		cancel: () => setPreview(null),
	};
}
