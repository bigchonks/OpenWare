import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
// OPENWARE_PROJECT   the project, whose fixtures are in product/fixtures/<project>/
// OPENWARE_TOOL      the tool's directory under tools/
// OPENWARE_HEADLESS  a native tool's headless binary; without it the tool's src/headless.ts is loaded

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
	const path = join(ROOT, "product/fixtures", setting("OPENWARE_PROJECT"), name);
	return { name: basename(name), bytes: new Uint8Array(readFileSync(path)) };
}

/**
 * A new session of the tool under test, closed when the test finishes. `env` adds environment
 * variables for a native tool's headless binary, such as OPENWARE_UPDATE_TEST.
 */
export async function session<State>(
	env: Readonly<Record<string, string>> = {},
): Promise<HeadlessSession<State>> {
	const binary = process.env.OPENWARE_HEADLESS;
	if (binary) {
		const native = new NativeSession<State>(binary, [], env);
		onTestFinished(() => native.close());
		await native.load();
		return native;
	}
	const entry = join(ROOT, "tools", setting("OPENWARE_TOOL"), "src/headless.ts");
	const module = (await import(pathToFileURL(entry).href)) as {
		createSession?: CreateSession<State>;
	};
	if (typeof module.createSession !== "function") {
		throw new Error(
			`tools/${setting("OPENWARE_TOOL")}/src/headless.ts does not export createSession`,
		);
	}
	return await module.createSession();
}

/** A session that runs in a process of its own, which the test that started it ends. */
export type OwnSession<State> = HeadlessSession<State> & { close(): void };

/** The module that hosts a browser tool's session in a Node process, speaking as a headless binary does. */
const CHILD = fileURLToPath(new URL("./headless-child.ts", import.meta.url));

/**
 * A new session in a process of its own: a native tool's headless binary, or Node running a
 * browser tool's session (headless-child.ts). A command that never returns stops that process
 * and not the test's, so the bad-input tests use it. The caller ends it with `close`.
 */
export async function ownSession<State>(): Promise<OwnSession<State>> {
	const binary = process.env.OPENWARE_HEADLESS;
	const own = binary
		? new NativeSession<State>(binary, [], {})
		: new NativeSession<State>(process.execPath, [CHILD], {
				OPENWARE_TOOL: setting("OPENWARE_TOOL"),
			});
	await own.load();
	return own;
}

/** A new session with the named fixtures open. */
export async function opened<State>(...names: string[]): Promise<HeadlessSession<State>> {
	const tool = await session<State>();
	if (names.length > 0) {
		await tool.open(names.map(fixture));
	}
	return tool;
}

/**
 * The environment that gives a headless binary a home folder of its own, so that what one session
 * keeps on disk never reaches another session or the validator's own files. Windows finds its
 * folders through the system instead of these variables, so there a session uses the user's own.
 */
function homeEnvironment(home: string): Record<string, string> {
	return {
		HOME: home,
		XDG_CONFIG_HOME: join(home, ".config"),
		XDG_DATA_HOME: join(home, ".local/share"),
		XDG_STATE_HOME: join(home, ".local/state"),
		XDG_CACHE_HOME: join(home, ".cache"),
	};
}

/** A line of a headless binary's output as the response it is, or undefined for anything else. */
function parseResponse(line: string): NativeResponse | undefined {
	try {
		const value: unknown = JSON.parse(line);
		const isResponse =
			typeof value === "object" && value !== null && "id" in value && typeof value.id === "number";
		return isResponse ? (value as NativeResponse) : undefined;
	} catch {
		return undefined;
	}
}

/**
 * How long a failed write to the binary waits for the binary's exit to say why it failed. Only a
 * failing session pays this wait, so it is long enough for a busy machine to report the exit.
 */
const EXIT_GRACE_MS = 2000;

/** A headless binary, or another program that speaks as one, with one line of JSON each way per request. */
class NativeSession<State> implements HeadlessSession<State> {
	private readonly child: ChildProcessWithoutNullStreams;
	private readonly folder = mkdtempSync(join(tmpdir(), "openware-headless-"));
	private readonly waiting = new Map<number, (response: NativeResponse) => void>();
	private next = 1;
	private cachedState: State | undefined;
	private cachedCommands: string[] = [];
	private exited: string | undefined;

	constructor(binary: string, args: readonly string[], env: Readonly<Record<string, string>>) {
		const home = join(this.folder, "home");
		mkdirSync(home);
		this.child = spawn(binary, args, {
			stdio: "pipe",
			// A session answers in English, whatever language the machine is in.
			env: { OPENWARE_LANGUAGE: "en", ...process.env, ...env, ...homeEnvironment(home) },
		});
		let stderr = "";
		this.child.stderr.on("data", (chunk: Buffer) => {
			stderr = (stderr + chunk.toString()).slice(-4000);
		});
		this.child.on("error", (error) => {
			this.exited = `the headless binary did not start: ${error.message}`;
			this.failWaiting(this.exited);
		});
		this.child.on("exit", (code) => {
			this.exited = `the headless binary exited with ${code}: ${stderr}`;
			this.failWaiting(this.exited);
		});
		// A write to a binary that is ending, or that never started, fails here, sometimes before
		// the event that says why. That event gets a moment to arrive, because its message has the
		// exit code and what the binary wrote; a binary that only stopped reading never sends one.
		this.child.stdin.on("error", (error) => {
			setTimeout(() => {
				this.exited ??= `the headless binary takes no more requests: ${error.message}`;
				this.failWaiting(this.exited);
			}, EXIT_GRACE_MS);
		});
		createInterface({ input: this.child.stdout }).on("line", (line) => {
			const response = parseResponse(line);
			if (response === undefined) {
				const start = line.slice(0, 200);
				this.failWaiting(`the headless binary wrote a line that is not a response: ${start}`);
				return;
			}
			this.waiting.get(response.id)?.(response);
			this.waiting.delete(response.id);
		});
	}

	/** Answers every request still waiting with a failure. */
	private failWaiting(error: string): void {
		for (const answer of this.waiting.values()) {
			answer({ id: 0, ok: false, error });
		}
		this.waiting.clear();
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
		try {
			const name = (await this.request({ op: "save", path, options })) as string;
			return { name, bytes: new Uint8Array(readFileSync(path)) };
		} finally {
			if (!this.exited) {
				await this.refresh();
			}
		}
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
		// The binary may still be writing to its home while it exits.
		rmSync(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
	}
}
