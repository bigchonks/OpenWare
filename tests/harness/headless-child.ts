import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
	CreateSession,
	HeadlessSession,
	NativeRequest,
} from "../../packages/tool-sdk/src/headless/index.ts";
import { NEW_SESSION } from "./headless-protocol.ts";

// A browser tool's headless session in a process of its own, speaking as a native tool's headless
// binary does: one JSON request per line on standard input, one response per line on standard
// output (NativeRequest and NativeResponse). Node runs this module as it is; validation.ts starts
// it for the tests that have to outlive what they give a tool. OPENWARE_TOOL names the tool.
//
// Besides the tool's own commands it takes NEW_SESSION (headless-protocol.ts).

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

// Whatever the tool prints goes to standard error: standard output carries responses only.
console.log = console.error;
console.info = console.error;
console.debug = console.error;

// A page lives on after an error nothing caught, so this process does too.
process.on("unhandledRejection", (reason) => console.error("unhandled rejection:", reason));
process.on("uncaughtException", (error) => console.error("uncaught exception:", error));

/** `value` with each {name, path} in it read from disk and given as {name, bytes}. */
function files(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(files);
	if (value === null || typeof value !== "object") return value;
	const record = value as Record<string, unknown>;
	const keys = Object.keys(record);
	if (keys.length === 2 && typeof record.name === "string" && typeof record.path === "string") {
		return { name: record.name, bytes: new Uint8Array(readFileSync(record.path)) };
	}
	return Object.fromEntries(keys.map((key) => [key, files(record[key])]));
}

async function answer(
	request: NativeRequest,
	current: HeadlessSession,
	create: CreateSession,
): Promise<{ session: HeadlessSession; result: unknown }> {
	if (request.op === "open") {
		await current.open(files(request.files) as { name: string; bytes: Uint8Array }[]);
		return { session: current, result: null };
	}
	if (request.op === "run" && request.command === NEW_SESSION) {
		return { session: await create(), result: null };
	}
	if (request.op === "run") {
		const args = files(request.args) as Record<string, unknown>;
		return { session: current, result: (await current.run(request.command, args)) ?? null };
	}
	if (request.op === "save") {
		const saved = await current.save(request.options);
		writeFileSync(request.path, saved.bytes);
		return { session: current, result: saved.name };
	}
	const result = request.op === "commands" ? current.commands() : current.state();
	return { session: current, result };
}

const entry = join(ROOT, "tools", process.env.OPENWARE_TOOL ?? "", "src/headless.ts");
const module = (await import(pathToFileURL(entry).href)) as { createSession: CreateSession };
let session = await module.createSession();

// One request at a time, in the order they came, as a headless binary answers them.
for await (const line of createInterface({ input: process.stdin })) {
	const request = JSON.parse(line) as NativeRequest;
	let response: Record<string, unknown>;
	try {
		const done = await answer(request, session, module.createSession);
		session = done.session;
		response = { id: request.id, ok: true, result: done.result };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		response = { id: request.id, ok: false, error: message };
	}
	process.stdout.write(`${JSON.stringify(response)}\n`);
}
