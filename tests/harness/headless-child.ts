import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
	CreateSession,
	HeadlessSession,
	NativeRequest,
} from "../../packages/tool-sdk/src/headless/index.ts";
import { decode, END_SESSION, encode, isPlainObject, NEW_SESSION } from "./headless-protocol.ts";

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

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const TOOL = process.env.OPENWARE_TOOL ?? "";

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

const entry = join(ROOT, "tools", TOOL, "src/headless.ts");
const module = (await import(pathToFileURL(entry).href)) as { createSession?: CreateSession };
const sessions = new Map<number, HeadlessSession>();

async function started(number: number): Promise<HeadlessSession> {
	if (typeof module.createSession !== "function") {
		throw new Error(`tools/${TOOL}/src/headless.ts does not export createSession`);
	}
	const session = await module.createSession();
	sessions.set(number, session);
	return session;
}

async function answer(request: Request): Promise<unknown> {
	const number = request.session ?? 0;
	if (request.op === "run" && request.command === NEW_SESSION) {
		await started(number);
		return undefined;
	}
	if (request.op === "run" && request.command === END_SESSION) {
		sessions.delete(number);
		return undefined;
	}
	const current = sessions.get(number) ?? (await started(number));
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
