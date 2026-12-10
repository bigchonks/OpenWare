import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Notch Filter removes a tone at its frequency and lets a steady level through", async () => {
	const tool = createSession();
	const tone = Float32Array.from({ length: 8000 }, (_, i) => 0.5 + Math.sin((Math.PI * i) / 40));
	addTrack("tone", 8000, [tone]);
	await tool.run("select.all");
	await tool.run("effect.notch-filter", { frequency: 100 });
	const tail = Array.from(project.tracks[0]?.channels[0]?.subarray(4000) ?? []);
	expect(Math.max(...tail) - Math.min(...tail)).toBeLessThan(0.01);
	expect(tail[0]).toBeCloseTo(0.5, 2);
});
