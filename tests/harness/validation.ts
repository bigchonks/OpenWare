import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { onTestFinished } from "vitest";
import type {
	CreateSession,
	HeadlessFile,
	HeadlessSession,
	NativeRequest,
	NativeResponse,
} from "../../packages/tool-sdk/src/headless/index.ts";

// Settings come from the environment, which the harness sets:
// SUITE_PROJECT   the project, whose fixtures are in product/fixtures/<project>/
// SUITE_TOOL      the tool's directory under tools/
// SUITE_HEADLESS  a native tool's headless binary; without it the tool's src/headless.ts is loaded

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));

function setting(name: string): string {
	const value = process.env[name];
	if (!value) {
		throw new Error(`${name} is not set; run validation tests through the harness`);
	}
	return value;
}

/** A fixture from product/fixtures/<project>/. */
export function fixture(name: string): HeadlessFile {
	const path = join(ROOT, "product/fixtures", setting("SUITE_PROJECT"), name);
	return { name: basename(name), bytes: new Uint8Array(readFileSync(path)) };
}

/**
 * A new session of the tool under test, closed when the test finishes. `env` adds environment
 * variables for a native tool's headless binary, such as SUITE_UPDATE_TEST.
 */
export async function session<State>(
	env: Readonly<Record<string, string>> = {},
): Promise<HeadlessSession<State>> {
	const binary = process.env.SUITE_HEADLESS;
	if (binary) {
		const native = new NativeSession<State>(binary, env);
		onTestFinished(() => native.close());
		await native.load();
		return native;
	}
	const entry = join(ROOT, "tools", setting("SUITE_TOOL"), "src/headless.ts");
	const module = (await import(pathToFileURL(entry).href)) as {
		createSession?: CreateSession<State>;
	};
	if (typeof module.createSession !== "function") {
		throw new Error(`tools/${setting("SUITE_TOOL")}/src/headless.ts does not export createSession`);
	}
	return await module.createSession();
}

/** A new session with the named fixtures open. */
export async function opened<State>(...names: string[]): Promise<HeadlessSession<State>> {
	const tool = await session<State>();
	if (names.length > 0) {
		await tool.open(names.map(fixture));
	}
	return tool;
}

/** A native tool's headless binary, one line of JSON each way per request. */
class NativeSession<State> implements HeadlessSession<State> {
	private readonly child: ChildProcessWithoutNullStreams;
	private readonly folder = mkdtempSync(join(tmpdir(), "suite-headless-"));
	private readonly waiting = new Map<number, (response: NativeResponse) => void>();
	private next = 1;
	private cachedState: State | undefined;
	private cachedCommands: string[] = [];
	private exited: string | undefined;

	constructor(binary: string, env: Readonly<Record<string, string>>) {
		this.child = spawn(binary, [], { stdio: "pipe", env: { ...process.env, ...env } });
		let stderr = "";
		this.child.stderr.on("data", (chunk: Buffer) => {
			stderr = (stderr + chunk.toString()).slice(-4000);
		});
		this.child.on("error", (error) => {
			this.exited = `the headless binary did not start: ${error.message}`;
			for (const answer of this.waiting.values()) {
				answer({ id: 0, ok: false, error: this.exited });
			}
			this.waiting.clear();
		});
		this.child.on("exit", (code) => {
			this.exited = `the headless binary exited with ${code}: ${stderr}`;
			for (const answer of this.waiting.values()) {
				answer({ id: 0, ok: false, error: this.exited });
			}
			this.waiting.clear();
		});
		createInterface({ input: this.child.stdout }).on("line", (line) => {
			const response = JSON.parse(line) as NativeResponse;
			this.waiting.get(response.id)?.(response);
			this.waiting.delete(response.id);
		});
	}

	private async request(body: Record<string, unknown>): Promise<unknown> {
		if (this.exited) {
			throw new Error(this.exited);
		}
		const id = this.next++;
		const response = await new Promise<NativeResponse>((resolve) => {
			this.waiting.set(id, resolve);
			this.child.stdin.write(`${JSON.stringify({ id, ...body } as NativeRequest)}\n`);
		});
		if (!response.ok) {
			throw new Error(response.error);
		}
		return response.result;
	}

	private async refresh(): Promise<void> {
		this.cachedState = (await this.request({ op: "state" })) as State;
	}

	async open(files: readonly HeadlessFile[]): Promise<void> {
		const paths = files.map((file) => {
			const path = join(this.folder, `${this.next}-${file.name}`);
			writeFileSync(path, file.bytes);
			return { name: file.name, path };
		});
		await this.request({ op: "open", files: paths });
		await this.refresh();
	}

	/** `value` with each file in it written to the session folder and given as {name, path}. */
	private paths(value: unknown): unknown {
		if (Array.isArray(value)) return value.map((item) => this.paths(item));
		if (value !== null && typeof value === "object") {
			const record = value as Record<string, unknown>;
			if (record.bytes instanceof Uint8Array && typeof record.name === "string") {
				const path = join(this.folder, `${this.next++}-${record.name}`);
				writeFileSync(path, record.bytes);
				return { name: record.name, path };
			}
			return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, this.paths(v)]));
		}
		return value;
	}

	async run(command: string, args: Readonly<Record<string, unknown>> = {}): Promise<unknown> {
		try {
			return await this.request({ op: "run", command, args: this.paths(args) });
		} finally {
			if (!this.exited) {
				await this.refresh();
			}
		}
	}

	state(): State {
		if (this.cachedState === undefined) {
			throw new Error("Call open or run before state: a native session reads it after each one");
		}
		return this.cachedState;
	}

	async save(options: Readonly<Record<string, unknown>> = {}): Promise<HeadlessFile> {
		const path = join(this.folder, `saved-${this.next}`);
		const name = (await this.request({ op: "save", path, options })) as string;
		return { name, bytes: new Uint8Array(readFileSync(path)) };
	}

	commands(): string[] {
		return this.cachedCommands;
	}

	async load(): Promise<void> {
		this.cachedCommands = (await this.request({ op: "commands" })) as string[];
		await this.refresh();
	}

	close(): void {
		this.child.stdin.end();
		this.child.kill();
		rmSync(this.folder, { recursive: true, force: true });
	}
}
