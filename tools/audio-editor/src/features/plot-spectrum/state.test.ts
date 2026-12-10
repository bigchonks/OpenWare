import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

const RATE = 8000;
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
async function sineSelected(tool: ReturnType<typeof createSession>, hz: number) {
	addTrack("sine", RATE, [
		new Float32Array(RATE).map((_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / RATE)),
	]);
	await tool.run("select.all");
}

test("Export saves the spectrum of the selected audio, a heading and then one frequency and level pair per line", async () => {
	const tool = createSession();
	await sineSelected(tool, 1000);
	const file = await tool.save({ format: "spectrum", size: 512 });
	const [heading, ...lines] = text(file.bytes).trim().split("\n");
	expect(file.name).toBe("spectrum.txt");
	expect(heading).toBe("Frequency (Hz)\tLevel (dB)");
	expect(lines).toHaveLength(255);
	const loudest = lines
		.map((line) => line.split("\t").map(Number))
		.reduce((a, b) => ((b[1] ?? 0) > (a[1] ?? 0) ? b : a));
	expect(loudest[0]).toBe(1000);
});
