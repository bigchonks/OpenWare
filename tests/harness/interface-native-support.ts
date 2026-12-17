import { spawn } from "node:child_process";
import { appendFileSync, closeSync, fstatSync, openSync, readdirSync, readSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { input, type NativeApp, type NativeLocator, type Role } from "@openware/e2e/native";
import { soon } from "./interface-support.ts";

// How the owner's interface check finds and uses a native tool's control. The check of a tool
// (interface-native.spec.ts) and the check of Openware's own controls (native-controls.spec.ts) both
// use it, so a tool built from those controls is used exactly as the controls were proven.

export interface Target {
	role: string;
	name: string;
	menu: string[];
	dialog?: string | null;
}

/**
 * Opens the menus on the way to a control and returns it. A menu each track or item has, such as a
 * Track menu, is opened on the first one.
 */
export async function reach(app: NativeApp, target: Target): Promise<NativeLocator> {
	const [first, ...submenus] = target.menu;
	if (first !== undefined) {
		await app.getByRole("button", { name: first }).first().click();
		for (const name of submenus) await app.getByRole("menuitem", { name }).click();
	}
	const scope = target.dialog ? app.getByRole("dialog", { name: target.dialog }) : app;
	return scope.getByRole(target.role as Role, { name: target.name });
}

/**
 * Uses a control as a person would: types into a text box, steps a slider with the Right arrow and
 * a number field with the Up arrow, picks from a list. A number field that Up does not change gets
 * the Right arrow as well, which tools built before this check used Up answer to.
 */
export async function activate(
	control: NativeLocator,
	role: string,
	ran: () => Promise<boolean>,
): Promise<void> {
	if (role === "textbox") {
		await control.fill("Interface check");
	} else if (role === "slider") {
		await control.press("Right");
	} else if (role === "spinbutton") {
		await control.press("Up");
		if (!(await soon(ran))) await control.press("Right");
	} else if (role === "combobox") {
		await control.click();
		await input.press("Down");
		await input.press("Return");
	} else {
		await control.click();
	}
}

/** What a tool call of an MCP server came back with: its first piece of content, and whether it failed. */
export interface McpCalled {
	type: string;
	text?: string;
	data?: string;
	failed: boolean;
}

/** The tool's program as an MCP server, to ask as an agent's client does. */
export interface McpClient {
	request(method: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
	call(name: string, args?: Record<string, unknown>): Promise<McpCalled>;
	close(): void;
}

/** How long the program has to answer one request. */
const MCP_ANSWER_MS = 20_000;

/** Starts `binary mcp` in `folder` with `env` added to this process's own. */
export function mcpClient(binary: string, folder: string, env: Record<string, string>): McpClient {
	const child = spawn(binary, ["mcp"], {
		cwd: folder,
		env: { OPENWARE_LANGUAGE: "en", ...process.env, ...env },
	});
	const waiting = new Map<number, (message: Record<string, unknown>) => void>();
	let next = 1;
	createInterface({ input: child.stdout }).on("line", (line) => {
		const message = JSON.parse(line) as Record<string, unknown>;
		waiting.get(message.id as number)?.(message);
		waiting.delete(message.id as number);
	});
	const request = async (method: string, params: Record<string, unknown> = {}) => {
		const id = next++;
		const answer = new Promise<Record<string, unknown>>((resolve, reject) => {
			waiting.set(id, resolve);
			// A program that opens its window instead of serving never answers.
			const late = `${binary} mcp did not answer ${method} within ${MCP_ANSWER_MS / 1000} seconds`;
			setTimeout(() => reject(new Error(late)), MCP_ANSWER_MS);
		});
		child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
		const message = await answer;
		if (message.error !== undefined) throw new Error(JSON.stringify(message.error));
		return message.result as Record<string, unknown>;
	};
	return {
		request,
		call: async (name, args = {}) => {
			const result = await request("tools/call", { name, arguments: args });
			const [content] = result.content as Omit<McpCalled, "failed">[];
			return { type: "text", ...content, failed: result.isError === true };
		},
		close: () => {
			child.kill();
		},
	};
}

// What the tool did, for the winner check. tests/harness/native-session.sh starts the tool's programs
// under strace, which writes a trace for each start: every connection the program and each process
// it starts attempt, the sockets they bind, and every program they start. recordTraces turns the
// traces into security findings in OPENWARE_SECURITY_OUT, as interface-check.spec.ts records a
// browser tool's requests, and winner.py reports each new one as a high issue.

/** Something the tool did that the winner check reports as a security issue. */
export interface Finding {
	kind: "connection" | "program" | "record";
	detail: string;
}

/** The desktop session the tool ran in, whose own sockets are no finding. */
export interface Session {
	/** The session's folder, which holds its runtime folder, the accessibility bus and the sound server. */
	folder: string;
	/** The session's display, such as :1, whose X server listens on /tmp/.X11-unix/X1. */
	display: string;
	/** The D-Bus addresses of the session's buses: the session bus and the accessibility bus. */
	buses: string[];
}

/**
 * The C library's name service cache, which the C library tries on every user, group and host
 * lookup, whether a cache runs or not: a toolkit looking up the person's name tries it too.
 */
const NAME_SERVICE_CACHE = ["/var/run/nscd/socket", "/run/nscd/socket"];
/** How much of one trace is read: a program that connects without end writes the same lines again. */
const TRACE_BYTES = 16 * 1024 * 1024;
const DETAIL_CHARS = 300;
const ESCAPES: Record<string, number> = { n: 10, t: 9, r: 13, v: 11, f: 12 };

interface Call {
	pid: string;
	name: string;
	/** What strace wrote after the call's name, or after "resumed>" for the rest of a call. */
	args: string;
	resumed: boolean;
}

interface Socket {
	family: string;
	/** A Unix socket's path, or its abstract name after "@". */
	path?: string;
	address?: string | undefined;
	port?: number | undefined;
}

interface Started {
	path: string;
	argv: string[];
}

const CALL = /^(\d+)\s+(?:<\.\.\. (\w+) resumed>|(\w+)\()(.*)$/;

function calls(trace: string): Call[] {
	const found: Call[] = [];
	for (const line of trace.split("\n")) {
		const match = CALL.exec(line);
		if (match === null) continue;
		const [, pid = "", resumed, name, args = ""] = match;
		found.push({ pid, name: resumed ?? name ?? "", args, resumed: resumed !== undefined });
	}
	return found;
}

/** The string strace wrote at `from`, in double quotes with C escapes, and where it ends. */
function quoted(text: string, from: number): [string, number] | null {
	if (text[from] !== '"') return null;
	const bytes: number[] = [];
	let at = from + 1;
	while (at < text.length && text[at] !== '"') {
		const char = text[at] ?? "";
		if (char !== "\\") {
			bytes.push(...Buffer.from(char));
			at += 1;
			continue;
		}
		const rest = text.slice(at + 1, at + 4);
		const code = /^x[0-9a-fA-F]{2}|^[0-7]{1,3}/.exec(rest)?.[0];
		if (code !== undefined) {
			bytes.push(code[0] === "x" ? Number.parseInt(code.slice(1), 16) : Number.parseInt(code, 8));
			at += 1 + code.length;
		} else {
			bytes.push(ESCAPES[rest[0] ?? ""] ?? rest.charCodeAt(0));
			at += 2;
		}
	}
	let value = Buffer.from(bytes).toString("utf8");
	let end = at + 1;
	// A string longer than strace prints is cut short, and three dots follow it.
	if (text.startsWith("...", end)) {
		value += "...";
		end += 3;
	}
	return [value, end];
}

/** The address of a socket call, as strace writes it: {sa_family=AF_INET, sin_port=..., ...}. */
function socket(text: string): Socket | null {
	const family = /\{sa_family=(\w+)/.exec(text)?.[1];
	if (family === undefined) return null;
	if (family === "AF_UNIX") {
		const at = text.indexOf("sun_path=");
		if (at < 0) return { family, path: "" };
		const abstract = text[at + 9] === "@";
		const name = quoted(text, at + 9 + (abstract ? 1 : 0))?.[0] ?? "";
		return { family, path: abstract ? `@${name}` : name };
	}
	const port = /sin6?_port=htons\((\d+)\)/.exec(text)?.[1];
	const address =
		/inet_addr\("([^"]*)"\)/.exec(text)?.[1] ?? /inet_pton\(AF_INET6, "([^"]*)"/.exec(text)?.[1];
	return { family, address, port: port === undefined ? undefined : Number(port) };
}

/** The program and arguments an execve or execveat call starts. */
function started(call: Call): Started | null {
	const from = call.name === "execveat" ? call.args.indexOf('"') : 0;
	const path = from < 0 ? null : quoted(call.args, from);
	if (path === null) return null;
	const argv: string[] = [];
	let at = call.args.indexOf("[", path[1]);
	if (at >= 0) {
		at += 1;
		for (;;) {
			while (call.args[at] === "," || call.args[at] === " ") at += 1;
			const arg = quoted(call.args, at);
			if (arg === null) break;
			argv.push(arg[0]);
			at = arg[1];
		}
	}
	return { path: path[0], argv };
}

function loopback(address: string): boolean {
	return (
		address.startsWith("127.") ||
		address.startsWith("::ffff:127.") ||
		["::1", "0.0.0.0", "::"].includes(address)
	);
}

/** The ports the tool's own processes listen on, from every trace of the session. */
function ownPorts(traces: string[]): Set<number> {
	const ports = new Set<number>();
	for (const call of traces.flatMap(calls)) {
		if (call.name !== "bind" && call.name !== "getsockname") continue;
		const found = socket(call.args);
		if (found?.port && / = 0$/.test(call.args)) ports.add(found.port);
	}
	return ports;
}

/** Whether a Unix socket's path or abstract name is one of the session's own. */
function sessionSockets(session: Session): (path: string) => boolean {
	const named = new Set(NAME_SERVICE_CACHE);
	const display = /^:(\d+)/.exec(session.display)?.[1];
	if (display !== undefined) {
		named.add(`/tmp/.X11-unix/X${display}`);
		named.add(`@/tmp/.X11-unix/X${display}`);
	}
	for (const address of session.buses.flatMap((bus) => bus.split(";"))) {
		for (const [, key, value = ""] of address.matchAll(/(path|abstract)=([^,]*)/g)) {
			const name = value.replace(/%([0-9a-fA-F]{2})/g, (_, hex: string) =>
				String.fromCharCode(Number.parseInt(hex, 16)),
			);
			named.add(key === "abstract" ? `@${name}` : name);
		}
	}
	const folder = session.folder.replace(/\/+$/, "");
	return (path) =>
		named.has(path) ||
		(folder !== "" && (path.startsWith(`${folder}/`) || path.startsWith(`@${folder}/`)));
}

/** An argument as a person reads it in a command line: in double quotes when it needs them. */
function shellWord(word: string): string {
	return /^[\w@%+=:,./-]+$/.test(word) ? word : JSON.stringify(word);
}

/** Each connection of the trace that counts, as `connection` tells. */
function connections(trace: Call[], own: (path: string) => boolean, ports: Set<number>): string[] {
	const found = new Set<string>();
	for (const call of trace) {
		const address = call.name === "connect" && !call.resumed ? socket(call.args) : null;
		const detail = address === null ? null : connection(address, own, ports);
		if (detail !== null) found.add(detail);
	}
	return [...found];
}

/**
 * Each program the trace starts but the traced program itself, the first one it starts. A program
 * found along PATH, which takes a start for each folder tried, counts once, as the last one tried.
 */
function programs(trace: Call[]): string[] {
	const runs = new Map<string, Started>();
	let traced: string | undefined;
	for (const call of trace) {
		const exec = call.name === "execve" || call.name === "execveat";
		const run = exec && !call.resumed ? started(call) : null;
		if (run === null) continue;
		traced ??= run.path;
		runs.set(`${call.pid}\0${JSON.stringify(run.argv)}`, run);
	}
	const commands = [...runs.values()]
		.filter((run) => run.path !== traced)
		.map((run) => [run.path, ...run.argv.slice(1).map(shellWord)].join(" "));
	return [...new Set(commands.map((command) => command.slice(0, DETAIL_CHARS)))];
}

/**
 * What one trace says the tool did. A connection counts unless it goes to the session's own
 * sockets (its display, its buses and its sound server, all Unix sockets in the session), to the
 * C library's name service cache, or to a loopback port that one of the tool's own processes
 * listens on, as the platform's crate does to hand files to an open window or let an agent in.
 * Every other connection counts, whether it succeeded or not: an internet address, a loopback port
 * of another program, such as the name resolver on port 53, or a Unix socket of the machine, such
 * as the system bus. Every program started counts, but the traced program itself.
 */
export function traceFindings(
	trace: string,
	own: (path: string) => boolean,
	ports: Set<number>,
): Finding[] {
	const found = calls(trace);
	return [
		...connections(found, own, ports).map((detail) => ({ kind: "connection" as const, detail })),
		...programs(found).map((detail) => ({ kind: "program" as const, detail })),
	];
}

function connection(
	found: Socket,
	own: (path: string) => boolean,
	ports: Set<number>,
): string | null {
	// Connecting a datagram socket to AF_UNSPEC drops its peer: it reaches nothing.
	if (found.family === "AF_UNSPEC") return null;
	if (found.family === "AF_UNIX") {
		const path = found.path ?? "";
		return own(path) ? null : `the socket ${path || "without a name"}`.slice(0, DETAIL_CHARS);
	}
	if (found.family !== "AF_INET" && found.family !== "AF_INET6") {
		return `a socket of the family ${found.family}`;
	}
	const { address = "an unknown address", port } = found;
	if (port !== undefined && loopback(address) && ports.has(port)) return null;
	const host = found.family === "AF_INET6" ? `[${address}]` : address;
	return `${host} port ${port ?? "unknown"}${port === 53 ? ", a name lookup" : ""}`;
}

/** The start of a trace file, as much of it as is read. */
function readTrace(path: string): string {
	const file = openSync(path, "r");
	try {
		const buffer = Buffer.alloc(Math.min(fstatSync(file).size, TRACE_BYTES));
		return buffer.subarray(0, readSync(file, buffer, 0, buffer.length, 0)).toString("utf8");
	} finally {
		closeSync(file);
	}
}

/**
 * Whether a trace was changed while it was written: strace begins each with the start of the
 * program it traces. An empty trace is a start that was ended at once, before strace wrote.
 */
function changed(trace: string): boolean {
	return trace !== "" && !/^\d+\s+execve(?:at)?\(/.test(trace);
}

/**
 * Appends to `out` the findings of each trace in `folder`, one line per traced start, named after
 * the program the trace is of: the part of its file name before the first dot. A trace that cannot
 * be read, or that was changed, is a finding too: the tool runs as the session's user, and what the
 * trace held may have been taken away. native-session.sh runs this when the session ends, once
 * every traced process has ended.
 */
export function recordTraces(folder: string, out: string, session: Session): void {
	const traces = readdirSync(folder)
		.sort()
		.map((name) => {
			try {
				return { name, text: readTrace(join(folder, name)), error: null };
			} catch (error) {
				return { name, text: "", error: error instanceof Error ? error.message : String(error) };
			}
		});
	const own = sessionSockets(session);
	const ports = ownPorts(traces.map((trace) => trace.text));
	for (const { name, text, error } of traces) {
		const program = name.split(".")[0] ?? name;
		const findings = error === null ? traceFindings(text, own, ports) : [];
		const record = error ?? (changed(text) ? "it does not begin with the program's start" : null);
		if (record !== null) {
			findings.push({ kind: "record", detail: `the trace of ${program} is not whole: ${record}` });
		}
		if (findings.length > 0) {
			appendFileSync(out, `${JSON.stringify({ test: `native ${program}`, findings })}\n`);
		}
	}
}
