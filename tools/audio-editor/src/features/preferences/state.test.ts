import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = ReturnType<typeof createSession>;
const names = (tool: Session) => tool.state().tracks.map(({ name }) => name);

test("preferences.set changes the settings it names, which a restart keeps and a new session forgets", async () => {
	const tool = createSession();
	expect(tool.state().preferences).toMatchObject({
		defaultAudioTrackName: "Audio",
		shortSeekPeriod: 1,
	});
	await tool.run("preferences.set", { defaultAudioTrackName: "Voice", longSeekPeriod: 30 });
	await tool.run("app.restart");
	expect(tool.state().preferences).toMatchObject({
		defaultAudioTrackName: "Voice",
		shortSeekPeriod: 1,
		longSeekPeriod: 30,
	});
	await tool.run("tracks.add-stereo");
	expect(names(tool)).toEqual(["Voice 1"]);
	expect(createSession().state().preferences).toMatchObject({ defaultAudioTrackName: "Audio" });
});
