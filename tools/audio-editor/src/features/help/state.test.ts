import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

describe("Help", () => {
	it("lists the session's commands with shortcuts, Space for Play/Stop among them", async () => {
		const tool = createSession();
		const rows = (await tool.run("help.keyboard-shortcuts")) as { menu: string; name: string }[];
		expect(rows).toContainEqual({ menu: "Transport", name: "Play/Stop", shortcuts: ["Space"] });
		expect(rows.every((row) => row.menu !== "")).toBe(true);
	});
});
