import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

test("clip.envelope-point adds points in time order, moves one, and drops one moved out of the clip", async () => {
	const tool = createSession();
	addTrack("tone", 100, [new Float32Array(200)], [{ name: "tone", start: 1, end: 2 }]);
	const envelope = () => {
		const [track] = tool.state().tracks;
		return track?.kind === "wave" ? track.clips[0]?.envelope : undefined;
	};
	const place = (args: object) => tool.run("clip.envelope-point", { track: 0, clip: 0, ...args });
	await place({ time: 1.75, value: 0.5 });
	await place({ time: 1.25, value: 1 });
	await place({ time: 2.5, value: 1 });
	expect(envelope()).toEqual([
		{ time: 1.25, value: 1 },
		{ time: 1.75, value: 0.5 },
	]);
	await place({ point: 0, time: 1.5, value: 0.25 });
	expect(envelope()?.[0]).toEqual({ time: 1.5, value: 0.25 });
	await place({ point: 1, time: 0.5, value: 1 });
	expect(envelope()).toEqual([{ time: 1.5, value: 0.25 }]);
	expect(tool.state().history.steps.at(-1)?.name).toBe("Adjust Envelope");
});
