import type { AudioNoteTrack } from "@openware/tool-sdk/headless";
import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { readMidi } from "./logic/read-midi.ts";
import { writeMidi } from "./logic/write-midi.ts";

const NOTES = [
	{ pitch: 60, start: 0, end: 0.5 },
	{ pitch: 64, start: 0.5, end: 1.25 },
	{ pitch: 67, start: 0.5, end: 2 },
];

describe("note tracks", () => {
	it("reads back the notes it writes, in time order", () => {
		expect(readMidi(writeMidi([...NOTES].reverse()))).toEqual(NOTES);
	});

	it("follows tempo changes and running status", () => {
		// One track at 96 ticks a beat: a tempo of 1 s a beat, then C4 on for 96 ticks, closed with a running-status note on at velocity 0.
		const track = [
			0, 0xff, 0x51, 3, 0x0f, 0x42, 0x40, 0, 0x90, 60, 90, 0x60, 60, 0, 0, 0xff, 0x2f, 0,
		];
		const bytes = Uint8Array.from([
			...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96],
			...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, track.length, ...track],
		]);
		expect(readMidi(bytes)).toEqual([{ pitch: 60, start: 0, end: 1 }]);
		expect(() => readMidi(new Uint8Array(20))).toThrow();
	});

	it("imports a file as a note track, moves it by octaves and saves it", async () => {
		const tool = createSession();
		await tool.run("file.import-midi", { files: [{ name: "tune.mid", bytes: writeMidi(NOTES) }] });
		const track = () => tool.state().tracks[0] as AudioNoteTrack;
		expect([track().kind, track().name]).toEqual(["note", "tune"]);
		await tool.run("track.up-octave", { track: 0 });
		await tool.run("track.down-octave", { track: 0 });
		await tool.run("track.down-octave", { track: 0 });
		expect(track().notes.map(({ pitch }) => pitch)).toEqual([48, 52, 55]);
		const saved = await tool.save({ format: "midi" });
		expect(saved.name).toBe("tune.mid");
		expect(readMidi(saved.bytes).map(({ pitch }) => pitch)).toEqual([48, 52, 55]);
		await expect(
			tool.run("file.import-midi", { files: [{ name: "noise.mid", bytes: new Uint8Array(4) }] }),
		).rejects.toThrow("noise.mid");
	});
});
