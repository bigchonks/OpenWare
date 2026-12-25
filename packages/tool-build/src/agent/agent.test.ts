import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it, describe as suite } from "vitest";
import { describe } from "../../../tool-sdk/src/agent/catalog.ts";
import type { HeadlessSession } from "../../../tool-sdk/src/headless/index.ts";
import { type Catalog, type Io, serve } from "./index.ts";

// The same behaviour openware_native::agent's tests expect of a native tool, from a stand-in for a
// browser tool's session.

const CATALOG: Catalog = {
	project: "example",
	about: "The example tool edits one list of numbers.",
	commands: [
		{
			id: "edit.gain",
			feature: "example.edit",
			summary: "Multiplies every number. Rejects a gain of 0",
			args: [
				{ name: "gain", about: "what to multiply by", type: "number", default: 1, min: -8, max: 8 },
			],
			result: "the new numbers",
		},
		{
			id: "file.import",
			feature: "example.files",
			summary: "Adds the numbers of files",
			args: [{ name: "files", about: "the files to add", type: "files" }],
		},
		{ id: "view.zoom-in", feature: "example.view", summary: "Zooms in" },
	],
	save: [{ name: "format", about: "txt, the default, or json", type: "string" }],
};

interface State {
	numbers: number[];
}

/** A stand-in for a tool: a list of numbers that files add to and a gain multiplies. */
function createSession(): HeadlessSession<State> {
	let numbers: number[] = [];
	const read = (files: readonly { bytes: Uint8Array }[]) =>
		files.flatMap((file) => new TextDecoder().decode(file.bytes).trim().split(/\s+/).map(Number));
	return {
		open: async (files) => {
			numbers = read(files);
		},
		run: async (command, args = {}) => {
			if (command === "file.import") numbers.push(...read(args.files as { bytes: Uint8Array }[]));
			else if (command !== "edit.gain")
				throw new Error(`${command} is not a command of this build.`);
			else if (args.gain === 0) throw new Error("A gain of 0 leaves nothing.");
			else numbers = numbers.map((number) => number * Number(args.gain ?? 1));
			return command === "edit.gain" ? numbers : undefined;
		},
		state: () => ({ numbers }),
		save: async (options = {}) => ({
			name: `numbers.${String(options.format ?? "txt")}`,
			bytes: new TextEncoder().encode(numbers.join(" ")),
		}),
		commands: () => ["edit.gain", "file.import"],
	};
}

const folder = mkdtempSync(join(tmpdir(), "openware-agent-test-"));
const here = process.cwd();
process.chdir(folder);
writeFileSync(join(folder, "a.txt"), "1 2");
afterAll(() => {
	process.chdir(here);
	rmSync(folder, { recursive: true, force: true });
});

/** What a mode wrote for `args` and `input`: its exit code, its output lines and its errors. */
async function served(args: string[], input = "") {
	const [output, errors]: [string[], string[]] = [[], []];
	const io: Io = {
		input: async () => input,
		lines: async function* () {
			yield* input.split("\n");
		},
		output: (line) => output.push(line),
		errors: (line) => errors.push(line),
	};
	const tool = { name: "example", version: "1.2.3", catalog: CATALOG, createSession };
	return { code: await serve(tool, args, io), output, errors };
}

const call = (id: number, name: string, args: Record<string, unknown>) =>
	JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

suite("a browser tool's command line", () => {
	it("lists what the build implements and describes a command as a native tool's does", async () => {
		expect((await served(["commands"])).output).toEqual([
			"edit.gain  Multiplies every number\nfile.import  Adds the numbers of files",
		]);
		expect((await served(["commands", "FILES", "adds"])).output).toEqual([
			"file.import  Adds the numbers of files",
		]);
		const [text = ""] = (await served(["describe", "edit.gain"])).output;
		expect(text).toContain("    gain (number; default 1; -8 to 8): what to multiply by");
		expect(text).toContain("  Result: the new numbers");
		expect(await served(["describe", "edit.nothing"])).toMatchObject({
			code: 1,
			errors: ["edit.nothing is not a command; `commands` lists them"],
		});
	});

	it("opens, runs each command, prints the results and saves", async () => {
		const args = ["run", "--open", "a.txt", "--save", "out.json", "--option", "format=json"];
		const ran = await served([...args, "file.import", 'files=["a.txt"]', "edit.gain", "gain=2"]);
		expect(ran).toMatchObject({ code: 0, output: ["[2,4,2,4]"] });
		expect(readFileSync(join(folder, "out.json"), "utf8")).toBe("2 4 2 4");
		expect(await served(["run", "edit.gain", "gain=0"])).toMatchObject({
			code: 1,
			output: [],
			errors: ["A gain of 0 leaves nothing."],
		});
	});

	it("answers each step of a batch with a line and stops at a problem", async () => {
		const steps = [
			{ open: ["a.txt"] },
			{ state: ["numbers", 1] },
			{ run: "edit.gain", args: { gain: 0 } },
			{ save: "never.txt" },
		];
		const ran = await served(["batch"], JSON.stringify(steps));
		expect(ran.code).toBe(1);
		expect(ran.output.map((line) => JSON.parse(line))).toEqual([
			{ ok: true, result: null },
			{ ok: true, result: 2 },
			{ ok: false, problem: "A gain of 0 leaves nothing." },
		]);
		expect(existsSync(join(folder, "never.txt"))).toBe(false);
	});
});

suite("a browser tool's MCP server", () => {
	it("introduces itself, lists the six tools and answers a notification with nothing", async () => {
		const hello = { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t" } };
		const input = [
			JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: hello }),
			JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
			JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
			JSON.stringify({ jsonrpc: "2.0", id: 3, method: "resources/list" }),
		].join("\n");
		const answers = (await served(["mcp"], input)).output.map((line) => JSON.parse(line));
		expect(answers).toHaveLength(3);
		expect(answers[0].result).toMatchObject({
			protocolVersion: "2025-03-26",
			serverInfo: { name: "example", version: "1.2.3" },
		});
		expect(answers[1].result.tools.map((tool: { name: string }) => tool.name)).toEqual([
			"commands",
			"describe",
			"open",
			"run",
			"state",
			"save",
		]);
		expect(answers[1].result.tools[5].description).toContain(
			"format (string): txt, the default, or json",
		);
		expect(answers[2].error.code).toBe(-32601);
	});

	it("returns text, gives a problem as an error and keeps files inside its folder", async () => {
		const input = [
			call(1, "open", { files: ["a.txt"] }),
			call(2, "run", { command: "edit.gain", args: { gain: 2 } }),
			call(3, "run", { command: "edit.gain", args: { gain: 0 } }),
			call(4, "state", { path: ["numbers"] }),
			call(5, "save", { path: "inside.txt" }),
			call(6, "save", { path: "../outside.txt" }),
			call(7, "open", { files: ["/etc/hostname"] }),
		].join("\n");
		const results = (await served(["mcp"], input)).output.map((line) => JSON.parse(line).result);
		const text = (index: number) => results[index].content[0].text as string;
		expect(results.map((result) => result.isError)).toEqual([
			false,
			false,
			true,
			false,
			false,
			true,
			true,
		]);
		expect([text(0), text(2), text(4)]).toEqual([
			"Done.",
			`A gain of 0 leaves nothing.\nThe command:\n${describe(CATALOG, "edit.gain")}`,
			"Saved inside.txt (numbers.txt)",
		]);
		expect(JSON.parse(text(3))).toEqual([2, 4]);
		expect(text(5)).toContain("is outside the folders this server may use");
		expect(existsSync(join(folder, "../outside.txt"))).toBe(false);
	});
});
