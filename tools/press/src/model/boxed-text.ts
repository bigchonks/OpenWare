import type { Border } from "./border.ts";
import type { Borders } from "./border-strokes.ts";
import type { Line } from "./lines.ts";

/** Text of a line that one box is drawn round. */
interface TextBox {
	readonly left: number;
	readonly width: number;
	readonly border: Border;
}

function isSame(one: Border, other: Border): boolean {
	return JSON.stringify(one) === JSON.stringify(other);
}

/** The boxes round the text of a line, one for text side by side with the same border. */
export function textBoxesIn({ segments }: Line): TextBox[] {
	const boxes: TextBox[] = [];
	let isOpen = false;
	for (const { left, width, gap, look } of segments) {
		const { border } = look;
		const last = boxes.at(-1);
		if (border !== null && last && isOpen && gap === 0 && isSame(last.border, border)) {
			boxes[boxes.length - 1] = { ...last, width: left + width - last.left };
		} else if (border !== null) boxes.push({ left, width, border });
		isOpen = border !== null;
	}
	return boxes;
}

/** The same border on every side. */
export function allSides(border: Border): Borders {
	return { top: border, bottom: border, left: border, right: border };
}
