import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { gridStep } from "../../model/snap.ts";

describe("beats and measures", () => {
	it("lets the note values follow the time signature", async () => {
		const tool = createSession();
		await tool.run("project.time-signature", { upper: 6, lower: 8 });
		expect(gridStep("bar")).toBeCloseTo(3);
		expect(gridStep("1/8")).toBeCloseTo(0.5);
		await tool.run("project.time-signature", { lower: 5 });
		expect(tool.state().project).toMatchObject({ timeSignature: { upper: 6, lower: 8 } });
	});
});
