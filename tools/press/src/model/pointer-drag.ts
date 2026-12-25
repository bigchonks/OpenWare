import type { PagePoint } from "./hit-test.ts";

/** What a drag of the pointer over the pages does, from a press until the button is let go. */
export interface PointerDrag {
	/** Goes on to a point of a page. */
	move(point: PagePoint, event: MouseEvent): void;
	/** Ends where the pointer is, and tells whether that did anything. */
	drop?(): boolean;
	/** Ends without doing anything, as Escape does. */
	cancel?(): void;
}
