import { expect, test } from "vitest";
import { expectNear, openEditor, setCursor, wait } from "./support.ts";

test("audio.scrub.keys", async () => {
	const tool = await openEditor("gap.wav");
	await setCursor(tool, 1);
	await tool.run("transport.scrub-forwards", { held: true });
	await wait(tool, 0.5);
	const held = tool.state().transport.position;
	await tool.run("transport.scrub-forwards", { held: false });
	expect(held, "the audio position while I was held").toBeGreaterThan(1.2);
	const released = tool.state().transport.position;
	await wait(tool, 0.5);
	const later = tool.state().transport.position;
	expect(later, "the audio position after release").toBeCloseTo(released, 3);
	expect(later, "the audio position after release").toBeLessThan(held + 0.1);
});

test("audio.scrub.ruler", async () => {
	const tool = await openEditor("gap.wav");
	expect(tool.state().view.scrubRuler, "no Scrub ruler at first").toBe(false);
	await tool.run("transport.scrub-ruler", { on: true });
	expect(tool.state().view.scrubRuler, "the Scrub ruler shows").toBe(true);
	await tool.run("transport.scrub-to", { time: 1 });
	await tool.run("transport.scrub-to", { time: 2 });
	await wait(tool, 0.5);
	const { start, end } = tool.state().view;
	expectNear(tool.state().transport.position, 2, (end - start) / 100, "the audio position");
	// Stop ends scrubbing, and the play head follows the pointer again the next time.
	await tool.run("transport.stop");
	await tool.run("transport.scrub-to", { time: 1 });
	await wait(tool, 0.5);
	expectNear(tool.state().transport.position, 1, (end - start) / 100, "the audio position");
});
