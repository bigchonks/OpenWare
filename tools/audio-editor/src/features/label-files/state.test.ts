import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const file = (name: string, text: string) => ({ name, bytes: new TextEncoder().encode(text) });

test("each label file becomes a label track named after it, and Export Labels saves them all", async () => {
	const tool = createSession();
	const files = [
		file("a.txt", "0.5\t0.5\tB\n"),
		file("b.srt", "1\n00:00:00,100 --> 00:00:00,300\nA\n"),
	];
	await tool.run("file.import-labels", { files });
	expect(tool.state().tracks.map((track) => [track.kind, track.name])).toEqual([
		["label", "a"],
		["label", "b"],
	]);
	const saved = await tool.save({ format: "labels", name: "all.txt" });
	expect(new TextDecoder().decode(saved.bytes)).toBe(
		"0.100000\t0.300000\tA\n0.500000\t0.500000\tB\n",
	);
});
