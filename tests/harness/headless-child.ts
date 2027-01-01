import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "yaml";
import type {
	CreateSession,
	HeadlessSession,
	NativeRequest,
} from "../../packages/tool-sdk/src/headless/index.ts";
import type { Capability } from "../../packages/tool-sdk/src/protocol.ts";
import {
	createFakePlatform,
	type FakePlatform,
} from "../../packages/tool-sdk/src/testing/platform.ts";
import type { JsonValue } from "../../packages/tool-sdk/src/types.ts";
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

// A browser tool's headless sessions in a process of their own, speaking as a native tool's headless
// binary does: one JSON request per line on standard input, one response per line on standard
// output (NativeRequest and NativeResponse), with values JSON lacks in the encoding of
// headless-protocol.ts. Node runs this module as it is; validation.ts starts it under Node's
// permission model, so the tool reads only the repository and its session folder, writes only
// that folder, and starts nothing. OPENWARE_TOOL names the tool.
//
// A request names its session with `session`, a number, or goes to session 0. A session starts
// with the first request that names it; NEW_SESSION starts it again and END_SESSION ends it
// (headless-protocol.ts).
//
// Each session gets a platform of its own: the SDK's in-memory shell, which answers the bridge's
// session state and scratch storage as far as the tool's tool.yaml declares them. NEW_SESSION may
// say what it starts with, and PLATFORM gives what the session handed it.

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const TOOL = process.env.OPENWARE_TOOL ?? "";
/** The tool's module, built once for the whole run (headless-build.ts). Without it the sources load. */
const BUILT_TOOL = process.env.OPENWARE_BUILT_TOOL;

// Whatever the tool prints goes to standard error: standard output carries responses only.
console.log = console.error;
console.info = console.error;
console.debug = console.error;

// A page lives on after an error nothing caught, so this process does too.
process.on("unhandledRejection", (reason) => console.error("unhandled rejection:", reason));
process.on("uncaughtException", (error) => console.error("uncaught exception:", error));

type Request = NativeRequest & { readonly session?: number };

/** `value` with each {name, path} in it read from disk and given as {name, bytes}. */
function files(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(files);
	if (!isPlainObject(value)) return value;
	const keys = Object.keys(value);
	if (keys.length === 2 && typeof value.name === "string" && typeof value.path === "string") {
		return { name: value.name, bytes: new Uint8Array(readFileSync(value.path)) };
	}
	return Object.fromEntries(keys.map((key) => [key, files(value[key])]));
}

/** Of `usable`, the capabilities the tool's tool.yaml declares, which the shell would grant it. */
function declared(usable: readonly Capability[]): Capability[] {
	try {
		const manifest = parse(readFileSync(join(ROOT, "tools", TOOL, "tool.yaml"), "utf8")) as {
			capabilities?: unknown;
		} | null;
		const listed = manifest?.capabilities;
		return usable.filter((capability) => Array.isArray(listed) && listed.includes(capability));
	} catch {
		return [];
	}
}

/** What a session's platform answers: the capabilities of HeadlessPlatform the tool declares. */
const GRANTED = declared(["session.state", "session.live", "storage.scratch"]);
const NEW_DEVICE: PlatformStart = { state: null, scratch: {} };

const entry = BUILT_TOOL ?? join(ROOT, "tools", TOOL, "src/headless.ts");
const module = (await import(/* @vite-ignore */ pathToFileURL(entry).href)) as {
	createSession?: CreateSession;
};

interface Running {
	session: HeadlessSession;
	platform: FakePlatform;
}

const sessions = new Map<number, Running>();

async function started(number: number, start: PlatformStart = NEW_DEVICE): Promise<Running> {
	if (typeof module.createSession !== "function") {
		throw new Error(`tools/${TOOL}/src/headless.ts does not export createSession`);
	}
	const platform = createFakePlatform({
		toolId: TOOL,
		capabilities: GRANTED,
		sessionState: start.state,
	});
	for (const [path, bytes] of Object.entries(start.scratch)) {
		platform.scratch.set(path, bytes.slice().buffer);
	}
	const bridge = platform.openware;
	const session = await module.createSession({ session: bridge.session, scratch: bridge.scratch });
	const running = { session, platform };
	sessions.set(number, running);
	return running;
}

function record({ sessionState, sessionSaves, scratch, place }: FakePlatform): PlatformRecord {
	const files = [...scratch].map(([path, data]) => [path, new Uint8Array(data)]);
	return { state: sessionState, saves: sessionSaves, place, scratch: Object.fromEntries(files) };
}

/** Quiet moments in a row after which a session has taken a change in, and the most it gets. */
const QUIET = 5;
const MOMENT_MS = 10;
const LONGEST_MS = 10_000;

/** Tells the session of another person's change and waits until it has nothing more to say to it. */
async function takeOthers(platform: FakePlatform, change: OthersChange): Promise<void> {
	if (!GRANTED.includes("session.live"))
		throw new Error(`tools/${TOOL}/tool.yaml does not declare session.live`);
	for (const [path, bytes] of Object.entries(change.scratch))
		platform.scratch.set(path, bytes.slice().buffer);
	platform.othersChange(() => change.state as JsonValue, change.base as JsonValue);
	platform.showPeople(change.people);
	let quiet = 0;
	let calls = platform.calls.length;
	for (let waited = 0; quiet < QUIET && waited < LONGEST_MS; waited += MOMENT_MS) {
		await new Promise((resolve) => setTimeout(resolve, MOMENT_MS));
		quiet = platform.calls.length === calls ? quiet + 1 : 0;
		calls = platform.calls.length;
	}
}

async function answer(request: Request): Promise<unknown> {
	const number = request.session ?? 0;
	if (request.op === "run" && request.command === NEW_SESSION) {
		await started(number, (request.args as { platform?: PlatformStart }).platform);
		return undefined;
	}
	if (request.op === "run" && request.command === END_SESSION) {
		sessions.delete(number);
		return undefined;
	}
	const { session: current, platform } = sessions.get(number) ?? (await started(number));
	if (request.op === "run" && request.command === PLATFORM) return record(platform);
	if (request.op === "run" && request.command === OTHERS)
		return await takeOthers(platform, request.args as unknown as OthersChange);
	if (request.op === "open") {
		await current.open(files(request.files) as { name: string; bytes: Uint8Array }[]);
		return undefined;
	}
	if (request.op === "run") {
		return await current.run(request.command, files(request.args) as Record<string, unknown>);
	}
	if (request.op === "save") {
		const saved = await current.save(request.options);
		writeFileSync(request.path, saved.bytes);
		return saved.name;
	}
	return request.op === "commands" ? current.commands() : current.state();
}

// One request at a time, in the order they came, as a headless binary answers them.
for await (const line of createInterface({ input: process.stdin })) {
	const request = decode(JSON.parse(line)) as Request;
	let response: Record<string, unknown>;
	try {
		response = { id: request.id, ok: true, result: encode(await answer(request)) };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		response = { id: request.id, ok: false, error: message };
	}
	process.stdout.write(`${JSON.stringify(response)}\n`);
}
