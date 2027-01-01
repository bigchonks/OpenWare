import { createHash } from "node:crypto";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BUILT, buildHeadless } from "./headless-build.ts";
import {
	ownSession,
	platformOf,
	ROOT,
	readable,
	reopen,
	scratchReferences,
	session,
} from "./validation.ts";

// A stand-in for a native tool's headless binary. FAKE_HEADLESS picks how it misbehaves on save.
const HEADLESS = `
const { closeSync, writeFileSync } = require("node:fs");
const { createInterface } = require("node:readline");
const fault = process.env.FAKE_HEADLESS;
let saves = 0;
let stuck = false;
const answer = (id, result) => console.log(JSON.stringify({ id, ok: true, result }));
createInterface({ input: process.stdin }).on("line", (line) => {
	const request = JSON.parse(line);
	if (request.op === "commands") answer(request.id, ["file.save-project"]);
	else if (request.op === "state") answer(request.id, { saves, problem: saves < 0 ? "Nothing to save" : null });
	else if (request.op === "save" && request.options.empty) {
		saves = -1;
		console.log(JSON.stringify({ id: request.id, ok: false, error: "Nothing to save" }));
	} else if (request.op === "save") {
		if (fault === "chatty") console.log("writing " + request.path);
		if (fault === "null") console.log("null");
		saves++;
		writeFileSync(request.path, "saved " + saves);
		answer(request.id, "project.aup4");
	} else if (request.op === "run" && fault === "dying" && !stuck) {
		// Stops reading requests a moment before it ends, as a binary that panics does.
		stuck = true;
		closeSync(0);
		console.error("panicked at the command");
		setTimeout(() => process.exit(3), 60);
	} else if (request.op === "run" && !stuck) {
		// Stops reading requests without ending, as a binary stuck in a command does.
		stuck = true;
		closeSync(0);
		setInterval(() => undefined, 1000);
	}
});
`;

interface FakeState {
	saves: number;
	problem: string | null;
}

const folder = mkdtempSync(join(tmpdir(), "openware-validation-support-"));
const previous = process.env.OPENWARE_HEADLESS;
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe.skipIf(process.platform === "win32")("a native tool's session", () => {
	beforeAll(() => {
		const binary = join(folder, "headless");
		writeFileSync(`${binary}.cjs`, HEADLESS);
		writeFileSync(binary, `#!/bin/sh\nexec '${process.execPath}' '${binary}.cjs'\n`);
		chmodSync(binary, 0o755);
		process.env.OPENWARE_HEADLESS = binary;
	});
	afterAll(() => {
		if (previous === undefined) delete process.env.OPENWARE_HEADLESS;
		else process.env.OPENWARE_HEADLESS = previous;
		rmSync(folder, { recursive: true, force: true });
	});

	it("gives the state as it is after a save", async () => {
		const tool = await session<FakeState>();
		expect(tool.commands()).toEqual(["file.save-project"]);
		expect(tool.state().saves).toBe(0);
		const saved = await tool.save();
		expect([saved.name, text(saved.bytes)]).toEqual(["project.aup4", "saved 1"]);
		expect(tool.state().saves).toBe(1);
		await expect(tool.save({ empty: true })).rejects.toThrow("Nothing to save");
		expect(tool.state().problem).toBe("Nothing to save");
	});

	it.each([
		["chatty", "writing "],
		["null", "null"],
	])(
		"fails a request when the binary writes a line that is no response (%s)",
		async (fault, line) => {
			const tool = await session<FakeState>({ FAKE_HEADLESS: fault });
			await expect(tool.save()).rejects.toThrow(
				`the headless binary wrote a line that is not a response: ${line}`,
			);
			expect(tool.state().saves).toBe(1);
		},
	);

	it("fails the requests of a binary that stops reading them", async () => {
		const tool = await session<FakeState>();
		let settled = false;
		const stuck = tool.run("transport.wait").finally(() => {
			settled = true;
		});
		stuck.catch(() => undefined);
		while (!settled) {
			tool.run("transport.stop").catch(() => undefined);
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		await expect(stuck).rejects.toThrow("the headless binary takes no more requests");
		await expect(tool.save()).rejects.toThrow("the headless binary takes no more requests");
	}, 15000);

	it("says how a binary ended when a request fails to reach it first", async () => {
		const tool = await session<FakeState>({ FAKE_HEADLESS: "dying" });
		let settled = false;
		const stuck = tool.run("transport.wait").finally(() => {
			settled = true;
		});
		stuck.catch(() => undefined);
		while (!settled) {
			tool.run("transport.stop").catch(() => undefined);
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		await expect(stuck).rejects.toThrow(
			"the headless binary exited with 3: panicked at the command",
		);
		await expect(tool.save()).rejects.toThrow("the headless binary exited with 3");
	}, 15000);

	it("says that a binary did not start", async () => {
		process.env.OPENWARE_HEADLESS = join(folder, "missing");
		try {
			await expect(session<FakeState>()).rejects.toThrow(/did not start|takes no more requests/);
		} finally {
			process.env.OPENWARE_HEADLESS = join(folder, "headless");
		}
	});
});

// A stand-in for a browser tool's src/headless.ts. It reaches Node through `globalThis.process`,
// as code that got past the security scan could.
const PROBE = `
const values = () => ({
	bytes: new Uint8Array([1, 2, 3]),
	samples: new Float32Array([0.25]),
	map: new Map([["a", { gone: undefined }]]),
	set: new Set([1n]),
	numbers: [Number.NaN, Infinity, -Infinity, -0],
	when: new Date(0),
	none: undefined,
});
function attempt(action) {
	try {
		action();
		return "done";
	} catch (error) {
		return error.code ?? error.message;
	}
}
let created = 0;
export async function createSession(platform) {
	created += 1;
	const saved = platform === undefined ? null : await platform.session.load();
	let count = saved?.count ?? 0;
	const node = globalThis.process;
	return {
		async open() {},
		async run(command, args) {
			if (command === "count") count += 1;
			if (command === "keep") {
				await platform.session.save({ count, file: "kept.bin" }, { title: "Count " + count });
				const write = platform.scratch.write("count.bin", new Uint8Array([count]));
				return await write.then(() => "written", (error) => error.code);
			}
			if (command === "values") return values();
			if (command === "echo") return args;
			if (command === "hang") return new Promise(() => undefined);
			if (command !== "escape") return undefined;
			const fs = node.getBuiltinModule("node:fs");
			const programs = node.getBuiltinModule("node:child_process");
			return {
				write: attempt(() => fs.writeFileSync(args.report, "{}")),
				read: attempt(() => fs.readFileSync(args.secret, "utf8")),
				start: attempt(() => programs.execFileSync(node.execPath, ["--version"])),
				exitCode: attempt(() => { node.exitCode = 9; }),
			};
		},
		state: () => ({ count, created, pid: node.pid, values: values() }),
		async save() {
			return { name: "count.bin", bytes: new Uint8Array([count]) };
		},
		commands: () => ["count", "keep", "values", "echo", "hang", "escape"],
	};
}
`;

const VALUES = {
	bytes: new Uint8Array([1, 2, 3]),
	samples: new Float32Array([0.25]),
	map: new Map([["a", { gone: undefined }]]),
	set: new Set([1n]),
	numbers: [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0],
	when: new Date(0),
	none: undefined,
};

interface ProbeState {
	count: number;
	created: number;
	pid: number;
	values: typeof VALUES;
}

describe.skipIf(process.platform === "win32")("what a browser tool's process may read", () => {
	it("holds the packages of a tree that links to another's, as a change checked in the sim does", () => {
		const base = realpathSync(mkdtempSync(join(tmpdir(), "openware-readable-")));
		try {
			const tree = join(base, "tree");
			mkdirSync(join(base, "node_modules/.pnpm"), { recursive: true });
			mkdirSync(join(tree, "node_modules"), { recursive: true });
			symlinkSync(join(base, "node_modules/.pnpm"), join(tree, "node_modules/.pnpm"));
			expect(readable(tree)).toEqual([tree, join(base, "node_modules/.pnpm")]);
		} finally {
			rmSync(base, { recursive: true, force: true });
		}
	});
});

describe("a browser tool's session", () => {
	const settings = { tool: process.env.OPENWARE_TOOL, headless: process.env.OPENWARE_HEADLESS };
	// The tool has to lie in the repository, the one place its process reads.
	let tool = "";
	let outside = "";
	let pid = 0;

	beforeAll(() => {
		tool = mkdtempSync(join(ROOT, "tests/harness/.headless-probe-"));
		mkdirSync(join(tool, "src"));
		writeFileSync(join(tool, "src/headless.ts"), PROBE);
		// The probe declares session.state and not storage.scratch.
		writeFileSync(join(tool, "tool.yaml"), "capabilities: [session.state, ui.theme]\n");
		outside = mkdtempSync(join(tmpdir(), "openware-validation-outside-"));
		writeFileSync(join(outside, "secret.txt"), "secret");
		process.env.OPENWARE_TOOL = relative(join(ROOT, "tools"), tool);
		delete process.env.OPENWARE_HEADLESS;
	});
	afterAll(() => {
		for (const [name, value] of [
			["OPENWARE_TOOL", settings.tool],
			["OPENWARE_HEADLESS", settings.headless],
		] as const) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
		rmSync(tool, { recursive: true, force: true });
		rmSync(outside, { recursive: true, force: true });
	});

	it("gives values JSON lacks as the tool gave them, both ways", async () => {
		const probe = await session<ProbeState>();
		expect(await probe.run("values")).toStrictEqual(VALUES);
		expect(probe.state().values).toStrictEqual(VALUES);
		const args = { file: { name: "a.bin", bytes: new Uint8Array([7]) }, at: new Date(1), no: -0 };
		expect(await probe.run("echo", args)).toStrictEqual(args);
		pid = probe.state().pid;
	});

	it("gives each session a fresh start in the test file's one process", async () => {
		const first = await session<ProbeState>();
		await first.run("count");
		await first.run("count");
		const second = await session<ProbeState>();
		await second.run("count");
		expect([first.state().count, second.state().count]).toEqual([2, 1]);
		expect((await first.save()).bytes).toEqual(new Uint8Array([2]));
		expect([first.state().pid, second.state().pid]).toEqual([pid, pid]);
	});

	it("starts a session with the platform's state and files, and gives what the session saved", async () => {
		const kept = { name: "kept.bin", bytes: new Uint8Array([5]) };
		const start = { state: { count: 2 }, scratch: { "kept.bin": kept.bytes } };
		const probe = await session<ProbeState>({}, start);
		expect(probe.state().count).toBe(2);
		await probe.run("count");
		expect(await probe.run("keep"), "storage.scratch is not declared").toBe("CAPABILITY_DENIED");
		const record = await platformOf(probe);
		expect(record).toStrictEqual({
			state: { count: 3, file: "kept.bin" },
			saves: [{ state: { count: 3, file: "kept.bin" }, title: "Count 3" }],
			scratch: { "kept.bin": new Uint8Array([5]) },
			place: null,
		});
		expect(scratchReferences(record, kept), "it is not named by what it holds").toEqual([]);
		const path = `files/${createHash("sha256").update(kept.bytes).digest("hex")}.bin`;
		const named = { ...record, state: { file: path }, scratch: { [path]: kept.bytes } };
		expect(scratchReferences(named, kept)).toEqual([path]);
		expect(scratchReferences(named, { ...kept, bytes: new Uint8Array([6]) })).toEqual([]);

		expect((await reopen<ProbeState>(probe)).state().count).toBe(3);
		const fresh = await session<ProbeState>();
		expect(fresh.state().count).toBe(0);
		expect(await platformOf(fresh)).toStrictEqual({
			...{ state: null, saves: [], scratch: {} },
			place: null,
		});
	});

	it("keeps the tool from files outside the repository, from writing, and from programs", async () => {
		const probe = await session<ProbeState>();
		const code = process.exitCode;
		const report = join(outside, "report.json");
		const secret = join(outside, "secret.txt");
		expect(await probe.run("escape", { report, secret })).toEqual({
			write: "ERR_ACCESS_DENIED",
			read: "ERR_ACCESS_DENIED",
			start: "ERR_ACCESS_DENIED",
			exitCode: "done",
		});
		expect(existsSync(report)).toBe(false);
		expect(process.exitCode).toBe(code);
		expect(probe.state().pid).not.toBe(process.pid);
	});

	it("leaves a process stuck in a command with the test that ran it", async () => {
		const probe = await session<ProbeState>();
		probe.run("hang").catch(() => undefined);
		expect(probe.state().pid).toBe(pid);
	});

	it("gives the next test a new process", async () => {
		const probe = await session<ProbeState>();
		await probe.run("count");
		expect(probe.state().count).toBe(1);
		expect(probe.state().pid).not.toBe(pid);
	});

	it("runs from a build as from its sources, and finds the files beside them", async () => {
		writeFileSync(join(tool, "src/beside.txt"), "found");
		writeFileSync(
			join(tool, "src/headless.ts"),
			`import { readFileSync } from "node:fs";
			export async function createSession(): Promise<object> {
				const text: string = readFileSync(new URL("./beside.txt", import.meta.url), "utf8");
				return { state: () => ({ text, program: process.argv[1] }), run() {}, commands: () => [] };
			}`,
		);
		const built = realpathSync(mkdtempSync(join(tmpdir(), "openware-built-test-")));
		await buildHeadless(process.env.OPENWARE_TOOL ?? "", built);
		process.env[BUILT] = built;
		try {
			const probe = await ownSession<{ text: string; program: string }>();
			expect(probe.state()).toEqual({ text: "found", program: join(built, "child.mjs") });
			probe.close();
		} finally {
			delete process.env[BUILT];
			rmSync(built, { recursive: true, force: true });
		}
	}, 30_000);
});
