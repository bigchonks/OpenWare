import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { expect, onTestFinished } from "vitest";
import type {
	HeadlessFile,
	HeadlessSession,
	NativeRequest,
	NativeResponse,
} from "../../packages/tool-sdk/src/headless/index.ts";
import { BUILT, CHILD_FILE, TOOL_FILE } from "./headless-build.ts";
import {
	decode,
	END_SESSION,
	encode,
	isPlainObject,
	NEW_SESSION,
	OTHERS,
	type OthersChange,
	PLATFORM,
	type PlatformRecord,
	type PlatformStart,
} from "./headless-protocol.ts";
import { Stopwatch } from "./speed.ts";

export type { PlatformRecord, PlatformStart };

// Settings come from the environment, which the harness sets:
// OPENWARE_PROJECT   the project, whose fixtures are in product/fixtures/<project>/
// OPENWARE_TOOL      the tool's directory under tools/
// OPENWARE_HEADLESS  a native tool's headless binary; without it the tool's src/headless.ts runs
//                    in a Node process of its own (headless-child.ts)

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
 * The process that hosts the browser tool's sessions, started by the first and kept for the next
 * test files of this worker: a tool takes seconds to start and to lay out its first page. A new one
 * takes over after FILES_A_PROCESS files, so what a tool never frees cannot pile up.
 */
let shared: HeadlessProcess | undefined;
/** The same for the other person of the tests that share a document. */
let elsewhere: HeadlessProcess | undefined;
let sessionCount = 0;
/** The test files the processes have served, and the one that runs now. */
let filesServed = 0;
let servedFile: string | undefined;
const FILES_A_PROCESS = 20;

function endProcesses(): void {
	shared?.close();
	elsewhere?.close();
	shared = undefined;
	elsewhere = undefined;
}

process.on("exit", endProcesses);

/** Counts the test file that asks for a session, and ends the processes when they served enough. */
function countFile(): void {
	const file = expect.getState().testPath;
	if (file === servedFile) return;
	servedFile = file;
	filesServed += 1;
	if (filesServed > FILES_A_PROCESS) {
		endProcesses();
		filesServed = 1;
	}
}

const NO_BRIDGE = "A native tool's session has no bridge: no session state and no scratch storage";

/**
 * A new session of the tool under test, closed when the test finishes. A native tool's runs in a
 * headless binary of its own; a browser tool's in the Node process this worker's browser sessions
 * share (headless-child.ts). `env` adds environment variables for a native tool's headless
 * binary, such as OPENWARE_UPDATE_TEST. `platform` is what a browser tool's session finds on its
 * platform as it starts, as when the sessions sidebar reopens a session; by default a new session
 * on an empty device.
 */
export async function session<State>(
	env: Readonly<Record<string, string>> = {},
	platform?: PlatformStart,
): Promise<HeadlessSession<State>> {
	const binary = process.env.OPENWARE_HEADLESS;
	if (binary) {
		if (platform !== undefined) throw new Error(NO_BRIDGE);
		const native = new NativeSession<State>(nativeProcess(binary, env), undefined, true);
		onTestFinished(() => native.close());
		await native.load();
		return native;
	}
	countFile();
	if (shared === undefined || shared.exited !== undefined) {
		shared?.close();
		shared = browserProcess();
	}
	const host = shared;
	sessionCount += 1;
	const browser = new NativeSession<State>(host, sessionCount, true);
	onTestFinished(async () => {
		host.watch.stop();
		// A test that ended with a request of its own unanswered may have left the process stuck
		// in a command, so the file's next test gets a new one.
		if (!browser.busy) return await browser.end();
		host.close();
		if (shared === host) shared = undefined;
	});
	await browser.restart(platform);
	return browser;
}

/** What a browser tool's session has handed its platform so far: its session state, every save and its scratch files. */
export async function platformOf(tool: HeadlessSession<unknown>): Promise<PlatformRecord> {
	if (!(tool instanceof NativeSession)) {
		throw new Error("platformOf takes a session that session(), opened() or ownSession() started");
	}
	return await tool.platform();
}

/**
 * A new session started as the sessions sidebar reopens the session `tool` runs: with the state it
 * saved last and its scratch files, as on the same device, unless `changes` gives others, such as
 * no scratch files for another device.
 */
export async function reopen<State>(
	tool: HeadlessSession<unknown>,
	changes: Partial<PlatformStart> = {},
): Promise<HeadlessSession<State>> {
	const { state, scratch } = await platformOf(tool);
	return await session<State>({}, { state, scratch, ...changes });
}

/** How the two people of a pair show to each other. */
export const PEOPLE = {
	one: { id: "page-one", name: "Ada", colour: "#b4235a" },
	other: { id: "page-other", name: "Grace", colour: "#0b7285" },
} as const;

/** Two people with one document open, each in a session of their own. */
export interface Pair<State> {
	readonly one: HeadlessSession<State>;
	readonly other: HeadlessSession<State>;
	/**
	 * Has both take in what the other did since they last met, as when both worked at the same moment
	 * and Openware brought their changes together: afterwards both have the same document. Each also
	 * hears where the other is, `one` as PEOPLE.one and `other` as PEOPLE.other.
	 */
	meet(): Promise<void>;
}

/**
 * Shares the document of the session `one` with another person, who opens it in a new session. That
 * has a process of its own, as the other person has a computer of their own.
 */
export async function share<State>(one: HeadlessSession<State>): Promise<Pair<State>> {
	const start = await platformOf(one);
	let base = start.state;
	if (elsewhere === undefined || elsewhere.exited !== undefined) elsewhere = browserProcess();
	const other = new NativeSession<State>(elsewhere);
	await other.restart({ state: base, scratch: start.scratch });
	return {
		one,
		other,
		async meet() {
			const mine = await platformOf(one);
			await takeOthers(other, {
				state: mine.state,
				scratch: mine.scratch,
				base,
				people: [{ ...PEOPLE.one, place: mine.place }],
			});
			const both = await platformOf(other);
			await takeOthers(one, {
				state: both.state,
				scratch: both.scratch,
				base: mine.state,
				people: [{ ...PEOPLE.other, place: both.place }],
			});
			base = (await platformOf(one)).state;
		},
	};
}

async function takeOthers(tool: HeadlessSession<unknown>, change: OthersChange): Promise<void> {
	if (!(tool instanceof NativeSession)) throw new Error("share takes a session of this test's");
	await tool.others(change);
}

/**
 * The strings in `record`'s session state that name one of its scratch files holding exactly `file`'s
 * bytes, and hold its SHA-256, without which Openware saves no file with a document.
 */
export function scratchReferences(record: PlatformRecord, file: HeadlessFile): string[] {
	const strings = (value: unknown): string[] => {
		if (typeof value === "string") return [value];
		return typeof value === "object" && value !== null ? Object.values(value).flatMap(strings) : [];
	};
	const expected = Buffer.from(file.bytes);
	const hash = createHash("sha256").update(expected).digest("hex");
	return strings(record.state).filter((path) => {
		if (!path.includes(hash)) return false;
		const kept = Object.hasOwn(record.scratch, path) ? record.scratch[path] : undefined;
		return kept !== undefined && Buffer.from(kept).equals(expected);
	});
}

/** A session that runs in a process of its own, which the test that started it ends. */
export type OwnSession<State> = HeadlessSession<State> & {
	close(): void;
	/** Why the session's process has ended, once it has. */
	readonly ended: string | undefined;
};

/** The module that hosts a browser tool's sessions in a Node process, speaking as a headless binary does. */
const CHILD = fileURLToPath(new URL("./headless-child.ts", import.meta.url));

/** Where the repository at `root` and its installed packages are. The paths are real ones, as Node's
 * permission model checks those: a change checked in the sim has its packages in the base's tree,
 * which its own node_modules links to (local/tree.py). */
export function readable(root: string): string[] {
	return [root, join(root, "node_modules/.pnpm")].map((path) => realpathSync(path));
}

/**
 * Node running headless-child.ts for the browser tool under test, under Node's permission model:
 * it reads the repository with its dependencies and its own folder, writes only that folder, and
 * starts no process or worker, loads no addon and reaches no network.
 */
function browserProcess(memory?: number): HeadlessProcess {
	const folder = sessionFolder();
	const built = process.env[BUILT];
	const flags = [
		"--permission",
		...readable(ROOT).map((path) => `--allow-fs-read=${path}`),
		`--allow-fs-read=${folder}`,
		`--allow-fs-write=${folder}`,
		...(built === undefined ? [] : [`--allow-fs-read=${built}`]),
	];
	const program = process.execPath;
	const child = built === undefined ? realpathSync(CHILD) : join(built, CHILD_FILE);
	const args = [...flags, child];
	// NODE_OPTIONS could loosen the flags, so the process gets none, and of the validator's own
	// environment only what formats dates and text.
	const kept = ["TZ", "LANG", "LC_ALL"].flatMap((name) => {
		const value = process.env[name];
		return value === undefined ? [] : [[name, value] as const];
	});
	const env = {
		...Object.fromEntries(kept),
		OPENWARE_TOOL: setting("OPENWARE_TOOL"),
		NODE_OPTIONS: "",
		...(built === undefined ? {} : { OPENWARE_BUILT_TOOL: join(built, TOOL_FILE) }),
	};
	const launch = { program, args, env, codec: TAGGED, inherit: false, bridge: true, memory };
	return new HeadlessProcess(launch, folder);
}

/** A native tool's headless binary, with `env` added to its environment. */
function nativeProcess(
	binary: string,
	env: Readonly<Record<string, string>>,
	memory?: number,
): HeadlessProcess {
	const shape = { args: [], codec: PLAIN, inherit: true, bridge: false };
	return new HeadlessProcess({ ...shape, program: binary, env, memory });
}

/**
 * A new session in a process of its own: a native tool's headless binary, or Node running a
 * browser tool's session (headless-child.ts). A command that never returns stops that process
 * and not the test's, so the bad-input tests use it. With `memory`, the process can take that many
 * megabytes and no more, on Linux; elsewhere it has no limit. The caller ends it with `close`.
 */
export async function ownSession<State>(memory?: number): Promise<OwnSession<State>> {
	const binary = process.env.OPENWARE_HEADLESS;
	const host = binary ? nativeProcess(binary, {}, memory) : browserProcess(memory);
	const own = new NativeSession<State>(host);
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

/** A new, empty folder for the files a process takes and gives, by its real path. */
function sessionFolder(): string {
	return realpathSync(mkdtempSync(join(tmpdir(), "openware-headless-")));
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

/** How values travel to a process and back: as plain JSON, or with what JSON lacks encoded. */
interface Codec {
	encode(value: unknown): unknown;
	decode(value: unknown): unknown;
}

const PLAIN: Codec = { encode: (value) => value, decode: (value) => value };
const TAGGED: Codec = { encode, decode };

/** How a headless process starts, and how values travel to it and back. */
interface Launch {
	program: string;
	args: readonly string[];
	env: Readonly<Record<string, string>>;
	codec: Codec;
	/** Whether the process also gets the validator's own environment. */
	inherit: boolean;
	/** Whether its sessions have a platform with the bridge's session state and scratch storage, as a browser tool's do. */
	bridge: boolean;
	/** The most memory it can take, in megabytes. */
	memory?: number | undefined;
}

/**
 * `program` and `args` started with at most `memory` megabytes of memory of its own, which a shell
 * sets before it becomes the program. An allocation past the limit fails, as on a computer with no
 * more to give. Node reserves far more than it uses, so the limit is on writable memory (-d) and not
 * on addresses (-v). Only Linux counts it so.
 */
function limited(program: string, args: readonly string[], memory?: number): [string, string[]] {
	if (memory === undefined || process.platform !== "linux") return [program, [...args]];
	return ["/bin/sh", ["-c", `ulimit -d ${memory * 1024}; exec "$0" "$@"`, program, ...args]];
}

/**
 * How long a failed write to the binary waits for the binary's exit to say why it failed. Only a
 * failing session pays this wait, so it is long enough for a busy machine to report the exit.
 */
const EXIT_GRACE_MS = 2000;

/** A headless binary, or another program that speaks as one, with one line of JSON each way per request. */
class HeadlessProcess {
	private readonly child: ChildProcessWithoutNullStreams;
	private readonly waiting = new Map<number, (response: NativeResponse) => void>();
	private next = 1;
	private readonly codec: Codec;
	readonly folder: string;
	readonly bridge: boolean;
	/** Takes the time of the commands of the sessions that are measured. */
	readonly watch: Stopwatch;
	exited: string | undefined;

	constructor(launch: Launch, folder = sessionFolder()) {
		const { env, codec, inherit, bridge } = launch;
		this.codec = codec;
		this.folder = folder;
		this.bridge = bridge;
		const home = join(folder, "home");
		mkdirSync(home);
		const [program, args] = limited(launch.program, launch.args, launch.memory);
		this.child = spawn(program, args, {
			stdio: "pipe",
			// A session answers in English, whatever language the machine is in.
			env: {
				OPENWARE_LANGUAGE: "en",
				...(inherit ? process.env : {}),
				...env,
				...homeEnvironment(home),
			},
		});
		this.watch = new Stopwatch(this.child.pid);
		let stderr = "";
		this.child.stderr.on("data", (chunk: Buffer) => {
			stderr = (stderr + chunk.toString()).slice(-4000);
		});
		this.child.on("error", (error) => {
			this.exited = `the headless binary did not start: ${error.message}`;
			this.failWaiting(this.exited);
		});
		this.child.on("exit", (code, signal) => {
			this.exited = `the headless binary exited with ${code ?? signal}: ${stderr}`;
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

	/** A path in the folder that no other file has. */
	file(name: string): string {
		return join(this.folder, `${this.next++}-${name}`);
	}

	/** Answers every request still waiting with a failure. */
	private failWaiting(error: string): void {
		for (const answer of this.waiting.values()) {
			answer({ id: 0, ok: false, error });
		}
		this.waiting.clear();
	}

	async request(body: Record<string, unknown>): Promise<unknown> {
		if (this.exited) {
			throw new Error(this.exited);
		}
		const id = this.next++;
		const line = JSON.stringify(this.codec.encode({ id, ...body } as NativeRequest));
		const response = await new Promise<NativeResponse>((resolve) => {
			this.waiting.set(id, resolve);
			this.child.stdin.write(`${line}\n`);
		});
		if (!response.ok) {
			throw new Error(response.error);
		}
		return this.codec.decode(response.result);
	}

	close(): void {
		this.child.stdin.end();
		this.child.kill();
		// The binary may still be writing to its home while it exits.
		rmSync(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
	}
}

/** A session in a headless process: the process's only one, or the numbered one of several. */
class NativeSession<State> implements HeadlessSession<State> {
	private readonly host: HeadlessProcess;
	private readonly number: number | undefined;
	private cachedState: State | undefined;
	private cachedCommands: string[] = [];
	private unanswered = 0;
	private readonly measured: boolean;

	constructor(host: HeadlessProcess, number?: number, measured = false) {
		this.host = host;
		this.number = number;
		this.measured = measured;
	}

	private async request(body: Record<string, unknown>): Promise<unknown> {
		this.unanswered += 1;
		try {
			return await this.host.request(
				this.number === undefined ? body : { ...body, session: this.number },
			);
		} finally {
			this.unanswered -= 1;
		}
	}

	/** Whether a request of this session has no answer yet. */
	get busy(): boolean {
		return this.unanswered > 0;
	}

	get ended(): string | undefined {
		return this.host.exited;
	}

	private async refresh(): Promise<void> {
		this.cachedState = (await this.request({ op: "state" })) as State;
	}

	/**
	 * A request that runs `command` and may change the state, after which the state is read, whether
	 * it failed or not. Reading the state is part of what the command takes.
	 */
	private async changing(command: string, body: Record<string, unknown>): Promise<unknown> {
		if (this.measured) this.host.watch.start(command);
		try {
			return await this.request(body);
		} finally {
			if (!this.host.exited) {
				await this.refresh();
			}
		}
	}

	async open(files: readonly HeadlessFile[]): Promise<void> {
		const paths = files.map((file) => {
			const path = this.host.file(file.name);
			writeFileSync(path, file.bytes);
			return { name: file.name, path };
		});
		await this.changing("open", { op: "open", files: paths });
	}

	/** `value` with each file in it written to the session folder and given as {name, path}. */
	private paths(value: unknown): unknown {
		if (Array.isArray(value)) return value.map((item) => this.paths(item));
		if (!isPlainObject(value)) return value;
		if (value.bytes instanceof Uint8Array && typeof value.name === "string") {
			const path = this.host.file(value.name);
			writeFileSync(path, value.bytes);
			return { name: value.name, path };
		}
		return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, this.paths(v)]));
	}

	async run(command: string, args: Readonly<Record<string, unknown>> = {}): Promise<unknown> {
		return await this.changing(command, { op: "run", command, args: this.paths(args) });
	}

	state(): State {
		if (this.cachedState === undefined) {
			throw new Error("Call open or run before state: a native session reads it after each one");
		}
		return this.cachedState;
	}

	async save(options: Readonly<Record<string, unknown>> = {}): Promise<HeadlessFile> {
		const path = this.host.file("saved");
		const name = (await this.changing("save", { op: "save", path, options })) as string;
		return { name, bytes: new Uint8Array(readFileSync(path)) };
	}

	commands(): string[] {
		return this.cachedCommands;
	}

	async load(): Promise<void> {
		this.cachedCommands = (await this.request({ op: "commands" })) as string[];
		await this.refresh();
	}

	/** Starts this session afresh in its process, with `platform` when given, then reads what `load` reads. */
	async restart(platform?: PlatformStart): Promise<void> {
		const args = platform === undefined ? {} : { platform };
		await this.request({ op: "run", command: NEW_SESSION, args });
		await this.load();
	}

	/** Gives the session the document as another person changed it. */
	async others(change: OthersChange): Promise<void> {
		if (!this.host.bridge) throw new Error(NO_BRIDGE);
		await this.request({ op: "run", command: OTHERS, args: change });
		await this.load();
	}

	/** What the session has handed its platform so far. */
	async platform(): Promise<PlatformRecord> {
		if (!this.host.bridge) throw new Error(NO_BRIDGE);
		return (await this.request({ op: "run", command: PLATFORM, args: {} })) as PlatformRecord;
	}

	/** Ends this session in a process that hosts others. */
	async end(): Promise<void> {
		await this.request({ op: "run", command: END_SESSION, args: {} }).catch(() => undefined);
	}

	/** Ends the session's process. */
	close(): void {
		if (this.measured) this.host.watch.stop();
		this.host.close();
	}
}
