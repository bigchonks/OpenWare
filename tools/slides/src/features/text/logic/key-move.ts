import type { MoveUnit } from "../../../shared/cursor-after.ts";

interface Pressed {
	readonly key: string;
	readonly ctrlKey: boolean;
	readonly altKey: boolean;
	readonly metaKey: boolean;
	readonly shiftKey: boolean;
}

interface KeyMove {
	readonly unit: MoveUnit;
	readonly direction: "forward" | "back";
	readonly select: boolean;
}

const CTRL_KEYS: Readonly<Record<string, Omit<KeyMove, "select">>> = {
	ArrowLeft: { unit: "word", direction: "back" },
	ArrowRight: { unit: "word", direction: "forward" },
	ArrowUp: { unit: "paragraph", direction: "back" },
	ArrowDown: { unit: "paragraph", direction: "forward" },
	Home: { unit: "text", direction: "back" },
	End: { unit: "text", direction: "forward" },
};

/**
 * How a key held with Ctrl moves the text cursor, which browsers do each in their own way. Undefined
 * for the other keys: the browser moves by characters and lines, as it knows the lines it draws.
 */
export function keyMove(pressed: Pressed): KeyMove | undefined {
	const move = CTRL_KEYS[pressed.key];
	const isOther = !pressed.ctrlKey || pressed.altKey || pressed.metaKey;
	return move === undefined || isOther ? undefined : { ...move, select: pressed.shiftKey };
}
