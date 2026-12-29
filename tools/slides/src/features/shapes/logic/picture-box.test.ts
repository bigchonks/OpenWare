// @vitest-environment node
import { expect, it } from "vitest";
import { pictureBox } from "./picture-box.ts";

it("shows the whole frame, and what is drawn outside of it", () => {
	const size = { width: 20, height: 10 };
	const inside = [5, 5] as const;
	const outside = [
		[-8, 5],
		[0, 14],
	] as const;
	expect(pictureBox([inside], size, 1)).toBe("-1 -1 22 12");
	expect(pictureBox([inside, ...outside], size, 1)).toBe("-9 -1 30 16");
});
