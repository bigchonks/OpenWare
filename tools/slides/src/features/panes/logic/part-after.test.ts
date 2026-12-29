// @vitest-environment node
import { expect, it } from "vitest";
import { partAfter } from "./part-after.ts";

const SHOWN = ["menu-bar", "toolbar-row", "slide-sorter", "task-pane", "status-bar"] as const;

it("moves on through the parts that show, and round again", () => {
	expect(partAfter("slide-sorter", SHOWN, 1)).toBe("status-bar");
	expect(partAfter("toolbar-row", SHOWN, 1)).toBe("task-pane");
	expect(partAfter("task-pane", SHOWN, 1)).toBe("slide-sorter");
});

it("moves back through them", () => {
	expect(partAfter("status-bar", SHOWN, -1)).toBe("slide-sorter");
	expect(partAfter("slide-sorter", SHOWN, -1)).toBe("task-pane");
});
