import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, setProject } from "../../model/project.ts";

async function zoomed() {
	const tool = createSession();
	addTrack("gap", 100, [new Float32Array(300)]);
	setProject("view", { start: 0, end: 1 });
	return tool;
}

describe("keeping the play head in view", () => {
	it("turns the page once the play head reaches the right edge", async () => {
		const tool = await zoomed();
		await tool.run("transport.play");
		await tool.run("transport.wait", { seconds: 0.5 });
		expect(tool.state().view).toMatchObject({ start: 0, end: 1 });
		await tool.run("transport.wait", { seconds: 0.6 });
		expect(tool.state().view.start).toBeCloseTo(1.1);
	});
});
