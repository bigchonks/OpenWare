import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decodeAudio, lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { AudioState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { folderWith, McpServer, tool } from "../../harness/agent.ts";
import { session } from "../../harness/validation.ts";
import { makeTone, random, type Tone } from "../audio/support.ts";

// The editor without its window, as a script or an AI agent uses it (docs/agents.md).

/** The level of the audio's first channel over a tenth of a second from `start`. */
function level(samples: Float32Array, rate: number, start: number): number {
	const part = samples.subarray(Math.round(start * rate), Math.round((start + 0.1) * rate));
	return Math.max(...part.map(Math.abs));
}

/** A folder holding a tone.wav drawn for `id`, as folderWith("tone.wav") holds the fixture. */
function folderWithTone(id: string): { folder: string; tone: Tone } {
	const tone = makeTone(random(id));
	const folder = folderWith();
	writeFileSync(join(folder, "tone.wav"), tone.file.bytes);
	return { folder, tone };
}

/** Expects `file` to be `tone` faded in: as long, quiet at its start and at full level at its end. */
async function expectFadedIn(file: string, tone: Tone): Promise<void> {
	expect(existsSync(file), `${file} was written`).toBe(true);
	const audio = await decodeAudio(new Uint8Array(readFileSync(file)));
	const samples = audio.channels[0] ?? new Float32Array();
	expect(lengthSeconds(audio), "its length in seconds").toBeCloseTo(tone.seconds, 2);
	expect(level(samples, audio.sampleRate, 0), "the level at the start").toBeLessThan(0.1);
	const end = level(samples, audio.sampleRate, tone.seconds - 0.1);
	expect(end, "the level at the end").toBeGreaterThan(0.8 * tone.amplitude);
}

test("audio.agents.commands", async () => {
	const folder = folderWith();
	const listed = await tool(["commands", "fade"], folder);
	expect(listed.code, listed.errors).toBe(0);
	const lines = listed.output.trim().split("\n");
	expect(lines.length, "commands with fade in their id or summary").toBeGreaterThan(1);
	for (const line of lines) expect(line.toLowerCase(), "a listed command").toContain("fade");
	expect(
		lines.some((line) => line.startsWith("effect.fade-in  ")),
		"effect.fade-in is listed",
	).toBe(true);
	const described = await tool(["describe", "effect.amplify"], folder);
	expect(described.code, described.errors).toBe(0);
	expect(described.output).toContain("effect.amplify\n");
	expect(described.output).toMatch(/^ {4}amplification: the gain in dB/m);
	expect(described.output).toMatch(/^ {4}allowClipping \(boolean; default false\): /m);
	const unknown = await tool(["describe", "effect.no-such"], folder);
	expect([unknown.code, unknown.errors.trim()]).toEqual([
		1,
		"effect.no-such is not a command; `commands` lists them",
	]);
});

test("audio.agents.run", async () => {
	const { folder, tone } = folderWithTone("audio.agents.run");
	const args = ["run", "--open", "tone.wav", "--save", "faded.wav", "select.all", "effect.fade-in"];
	const faded = await tool(args, folder);
	expect([faded.code, faded.errors]).toEqual([0, ""]);
	await expectFadedIn(join(folder, "faded.wav"), tone);

	const refused = await tool(["run", "--open", "tone.wav", "effect.fade-in"], folder);
	expect(refused.code, "a command that cannot run").toBe(1);
	expect(refused.errors.trim(), "the problem a person would be shown").not.toBe("");

	const steps = [
		{ open: ["tone.wav"] },
		{ run: "select.time", args: { start: 0.25, end: 0.75, tracks: [0] } },
		{ state: ["selection", "end"] },
		{ run: "effect.no-such" },
		{ save: "never.wav" },
	];
	const batch = await tool(["batch"], folder, JSON.stringify(steps));
	const answers = batch.output
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as { ok: boolean; result?: unknown });
	expect(batch.code, "a batch that meets a problem").toBe(1);
	expect(answers.map((answer) => answer.ok)).toEqual([true, true, true, false]);
	expect(answers[2]?.result).toBe(0.75);
	expect(existsSync(join(folder, "never.wav")), "nothing after the problem ran").toBe(false);
});

test("audio.agents.mcp", async () => {
	const { folder, tone } = folderWithTone("audio.agents.mcp");
	const server = new McpServer(folder);
	const hello = (await server.request("initialize", {
		protocolVersion: "2025-06-18",
		capabilities: {},
		clientInfo: { name: "validation", version: "1" },
	})) as {
		protocolVersion: string;
		capabilities: { tools?: unknown };
		serverInfo: { name: string };
	};
	expect(hello.protocolVersion).toBe("2025-06-18");
	expect(hello.capabilities.tools, "the server offers tools").toBeDefined();
	expect(hello.serverInfo.name).toBe("audio-editor");
	const { tools } = (await server.request("tools/list")) as { tools: { name: string }[] };
	expect(tools.map((one) => one.name)).toEqual([
		"commands",
		"describe",
		"open",
		"run",
		"state",
		"save",
	]);

	expect((await server.call("commands", { search: "fade in" })).text).toMatch(
		/^effect\.fade-in {2}/m,
	);
	expect(await server.call("open", { files: ["tone.wav"] })).toEqual({
		text: "Done.",
		failed: false,
	});
	expect((await server.call("run", { command: "effect.fade-in" })).failed, "nothing selected").toBe(
		true,
	);
	expect((await server.call("run", { command: "select.all" })).failed).toBe(false);
	expect((await server.call("run", { command: "effect.fade-in" })).failed).toBe(false);
	const name = await server.call("state", { path: ["tracks", 0, "name"] });
	expect(name).toEqual({ text: "tone", failed: false });
	expect((await server.call("save", { path: "faded.wav" })).failed).toBe(false);
	await expectFadedIn(join(folder, "faded.wav"), tone);

	const outside = await server.call("save", { path: "../outside.wav" });
	expect(outside.failed, "a file outside the server's folder").toBe(true);
	expect(outside.text).toContain("is outside the folders this server may use");
});

// The window itself is the winner check's to try (tests/harness/interface-native.spec.ts): here,
// the switch that lets agents into it.
test("audio.agents.window", async () => {
	const editor = await session<AudioState>();
	const allowed = () => editor.state().agents?.allowed;
	expect(allowed(), "agents are kept out until the person lets them in").toBe(false);
	await editor.run("agents.allow", { on: true });
	expect(allowed()).toBe(true);
	await editor.run("app.restart");
	expect(allowed(), "the switch is kept between sessions").toBe(true);
	await editor.run("agents.allow", { on: false });
	expect(allowed()).toBe(false);
});
