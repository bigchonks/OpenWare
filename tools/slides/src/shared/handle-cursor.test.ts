// @vitest-environment node
import { expect, it } from "vitest";
import { handleCursor } from "./handle-cursor.ts";

it("points the way the handle is dragged", () => {
	expect(handleCursor([0, -50], 0)).toBe("ns-resize");
	expect(handleCursor([50, 0], 0)).toBe("ew-resize");
	expect(handleCursor([50, 50], 0)).toBe("nwse-resize");
	expect(handleCursor([-50, 50], 0)).toBe("nesw-resize");
});

it("turns with the object", () => {
	expect(handleCursor([0, -50], 90)).toBe("ew-resize");
	expect(handleCursor([-50, -50], 100)).toBe("nesw-resize");
	expect(handleCursor([-50, 0], 315)).toBe("nesw-resize");
});
