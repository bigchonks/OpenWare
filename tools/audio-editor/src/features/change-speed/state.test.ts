import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

const changeSpeed = (settings: Record<string, unknown>) => ({
	effect: "effect.change-speed",
	settings,
});
test("Change Speed and Pitch keeps the multiplier, percent change and new length in step, and record speeds set them", async () => {
	const tool = createSession();
	addTrack("ramp", 8, [new Float32Array(8)]);
	await tool.run("select.all");
	expect(await tool.run("effect.settings", changeSpeed({ percentChange: 100 }))).toMatchObject({
		speedMultiplier: 2,
		newLength: "00:00:00.500",
	});
	const vinyl = await tool.run(
		"effect.settings",
		changeSpeed({ standardVinylRpmFrom: "45", standardVinylRpmTo: "78" }),
	);
	expect(vinyl).toHaveProperty("speedMultiplier", 78 / 45);
	expect(await tool.run("effect.settings", changeSpeed({ newLength: "00:00:02" }))).toHaveProperty(
		"percentChange",
		-50,
	);
});
test("Change Speed and Pitch plays the selection slower, lengthening it, between the samples where it falls", async () => {
	const tool = createSession();
	addTrack("ramp", 4, [Float32Array.of(0, 1, 2, 3)]);
	await tool.run("select.all");
	await tool.run("effect.change-speed", { speedMultiplier: 0.5 });
	expect(
		Array.from(project.tracks[0]?.channels[0] ?? [])
			.slice(0, 8)
			.join(),
	).toBe("0,0.5,1,1.5,2,2.5,3,3");
	expect(project.tracks[0]?.clips.map(({ name, end }) => `${name} ${end}`)).toEqual(["ramp 2"]);
});
