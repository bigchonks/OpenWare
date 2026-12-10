import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

test("a stereo export lays each sample's values out on one line after its index and the header", async () => {
	const tool = createSession();
	addTrack("pair", 4, [Float32Array.of(0.5, 0.25), Float32Array.of(-1, 0)]);
	await tool.run("select.all");
	const options = { measurementScale: "linear", index: "sample-count", optionalHeaderText: "Pair" };
	const saved = await tool.save({ format: "sample-data", ...options });
	expect(text(saved.bytes)).toBe("Pair\n0\t0.500000\t-1.000000\n1\t0.250000\t0.000000\n");
});
