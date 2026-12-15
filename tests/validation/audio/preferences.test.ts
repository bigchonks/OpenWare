import { expect, test } from "vitest";
import {
	emptyEditor,
	expectSelection,
	hundredths,
	openEditor,
	random,
	setCursor,
	trackNames,
	word,
} from "./support.ts";

/** A track name drawn for `id`, such as Kovami. */
function trackName(id: string): string {
	const made = word(random(id));
	return made[0]?.toUpperCase() + made.slice(1);
}

test("audio.preferences.track-name", async () => {
	const name = trackName("audio.preferences.track-name");
	const tool = await emptyEditor();
	await tool.run("preferences.set", { defaultAudioTrackName: name });
	await tool.run("tracks.add-mono");
	expect(trackNames(tool)).toEqual([`${name} 1`]);
});

test("audio.preferences.seek", async () => {
	const values = random("audio.preferences.seek");
	const [from, period] = [hundredths(values, 0, 0.4), hundredths(values, 1.2, 2)];
	const tool = await openEditor("gap.wav");
	await setCursor(tool, from);
	await tool.run("preferences.set", { shortSeekPeriod: period });
	await tool.run("cursor.seek-forward");
	expectSelection(tool, from + period, from + period);
});

test("audio.preferences.kept", async () => {
	const name = trackName("audio.preferences.kept");
	const tool = await emptyEditor();
	await tool.run("preferences.set", { defaultAudioTrackName: name });
	await tool.run("app.restart");
	// Changing the name and pressing Cancel runs no command and keeps the one set.
	expect(tool.state().preferences.defaultAudioTrackName).toBe(name);
	await tool.run("tracks.add-mono");
	expect(trackNames(tool)).toEqual([`${name} 1`]);
});
