import { expect, it } from "vitest";
import { ROOM_SIZE } from "../src/live-messages.ts";
import { personColour } from "../src/person-colours.ts";

/** How much white text stands out on a colour, as WCAG counts it. */
function contrast(colour: string): number {
	const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
		const part = Number.parseInt(colour.slice(at, at + 2), 16) / 255;
		return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	});
	return 1.05 / (0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05);
}

it("gives everyone in a full room a colour of their own, with readable white text on it", () => {
	const colours = Array.from({ length: ROOM_SIZE }, (_, number) => personColour(number));
	expect(new Set(colours).size).toBe(ROOM_SIZE);
	for (const colour of colours) {
		expect(colour).toMatch(/^#[0-9a-f]{6}$/);
		expect(contrast(colour), colour).toBeGreaterThanOrEqual(4.5);
	}
});
