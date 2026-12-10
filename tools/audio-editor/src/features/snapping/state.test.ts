import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

describe("snapping", () => {
	it("starts off at 1/8, and Snap turns the last mode chosen back on", async () => {
		const tool = createSession();
		expect(tool.state().view).toMatchObject({ snap: "off", snapTo: "1/8" });
		await tool.run("select.snap-mode", { mode: "prior" });
		await tool.run("view.snap", { on: false });
		await tool.run("view.snap");
		expect(tool.state().view).toMatchObject({ snap: "prior" });
	});
});
