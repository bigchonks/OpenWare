import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";
import { transportState } from "../../model/transport.ts";

describe("playback in a headless session", () => {
	it("moves the play head only as transport.wait says, and stops at the project's end", async () => {
		const tool = createSession();
		addTrack("tone", 10, [new Float32Array(10)]);
		await tool.run("transport.play");
		await tool.run("transport.wait", { seconds: 0.4 });
		expect(tool.state().transport.state).toBe("playing");
		expect(tool.state().transport.position).toBeCloseTo(0.4);
		await tool.run("transport.wait", { seconds: 1 });
		expect(tool.state().transport.state).toBe("stopped");
	});

	it("keeps the play head still while paused", async () => {
		const tool = createSession();
		addTrack("tone", 10, [new Float32Array(10)]);
		await tool.run("transport.play");
		await tool.run("transport.wait", { seconds: 0.2 });
		await tool.run("transport.pause");
		await tool.run("transport.wait", { seconds: 0.5 });
		expect(tool.state().transport).toMatchObject({ state: "paused" });
		expect(tool.state().transport.position).toBeCloseTo(0.2);
	});
});

describe("what playback sends to the playback device", () => {
	/** The peaks the session state gives as sent to the playback device. */
	const sent = () => transportState(0).output;

	it("sends each speaker's peak while playing, and nothing before or once stopped", async () => {
		const tool = createSession();
		addTrack("half", 10, [new Float32Array(10).fill(0.5)]);
		expect(sent()).toEqual([]);
		await tool.run("transport.play");
		await tool.run("transport.wait", { seconds: 0.5 });
		const peaks = sent().map((peak) => Math.round(peak * 100) / 100);
		expect(peaks).toEqual([-6.02, -6.02]);
		await tool.run("transport.wait", { seconds: 1 });
		expect(sent()).toEqual([]);
	});
});
