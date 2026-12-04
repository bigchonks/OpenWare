import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { onTestFinished } from "vitest";
import { ROOT } from "./validation.ts";

/** A tool answers in English, whatever language the machine is in. */
const ENGLISH = { OPENWARE_LANGUAGE: "en", ...process.env };

// The tool's command line and MCP server, as a script or an AI agent starts them (docs/agents.md):
// a native tool's program with a mode as its first argument. The tests of each project's agents
// feature use these helpers.

/** The program and the arguments that come before a mode. */
function program(): { command: string; args: string[] } {
	const binary = process.env.OPENWARE_HEADLESS;
	if (!binary)
		throw new Error("OPENWARE_HEADLESS is not set: only a native tool has a program yet");
	return { command: binary, args: [] };
}

/** A new folder holding copies of the named fixtures, removed when the test finishes. */
export function folderWith(...fixtures: string[]): string {
	const folder = mkdtempSync(join(tmpdir(), "openware-agent-"));
	onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
	const from = join(ROOT, "product/fixtures", process.env.OPENWARE_PROJECT ?? "");
	for (const name of fixtures) copyFileSync(join(from, name), join(folder, name));
	return folder;
}

export interface Ran {
	code: number | null;
	output: string;
	errors: string;
}

/** Runs the tool with `args` in `folder`, giving it `input`, and resolves when it ends. */
export function tool(args: string[], folder: string, input = ""): Promise<Ran> {
	const { command, args: first } = program();
	const child = spawn(command, [...first, ...args], { cwd: folder, env: ENGLISH });
	const ran: Ran = { code: null, output: "", errors: "" };
	child.stdout.on("data", (chunk: Buffer) => {
		ran.output += chunk.toString();
	});
	child.stderr.on("data", (chunk: Buffer) => {
		ran.errors += chunk.toString();
	});
	child.stdin.end(input);
	return new Promise((resolve, reject) => {
		child.on("error", reject);
		child.on("close", (code) => resolve({ ...ran, code }));
	});
}

/** What a tool call of an MCP server came back with. */
export interface Called {
	text: string;
	failed: boolean;
}

/** The tool's MCP server, started in `folder` and ended when the test finishes. */
export class McpServer {
	private readonly child: ChildProcessWithoutNullStreams;
	private readonly waiting = new Map<number, (message: Record<string, unknown>) => void>();
	private next = 1;

	constructor(folder: string, ...more: string[]) {
		const { command, args } = program();
		this.child = spawn(command, [...args, "mcp", ...more], { cwd: folder, env: ENGLISH });
		onTestFinished(() => {
			this.child.kill();
		});
		createInterface({ input: this.child.stdout }).on("line", (line) => {
			const message = JSON.parse(line) as Record<string, unknown>;
			this.waiting.get(message.id as number)?.(message);
			this.waiting.delete(message.id as number);
		});
	}

	/** Sends a request and resolves with its result. A JSON-RPC error rejects. */
	async request(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
		const id = this.next++;
		const answer = new Promise<Record<string, unknown>>((resolve) => {
			this.waiting.set(id, resolve);
		});
		this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
		const message = await answer;
		if (message.error !== undefined) throw new Error(JSON.stringify(message.error));
		return message.result;
	}

	/** Calls one of the server's tools. */
	async call(name: string, args: Record<string, unknown> = {}): Promise<Called> {
		const result = (await this.request("tools/call", { name, arguments: args })) as {
			content: { text: string }[];
			isError: boolean;
		};
		return { text: result.content[0]?.text ?? "", failed: result.isError };
	}
}
