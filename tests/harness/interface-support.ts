import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

// Shared by the interface specs: a tool that never answers must cost one short wait, not a whole
// test's time limit for every check of the plan.

/**
 * What `work` resolves with, or null when it takes longer than `ms`. Work that is given up on goes
 * on by itself; a failure it ends in later is dropped instead of reaching the test that runs then.
 */
export async function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<null>((resolve) => {
		timer = setTimeout(() => resolve(null), ms);
	});
	work.catch(() => undefined);
	try {
		return await Promise.race([work, late]);
	} finally {
		clearTimeout(timer);
	}
}

/** How a check used the interface, for a failure's message: the control it used or the keys it pressed. */
export function used(check: {
	kind: string;
	keys?: string;
	target?: { role: string; name: string; menu: string[]; dialog?: string | null };
}): string {
	if (check.kind === "shortcut") return `Pressing ${check.keys ?? "the shortcut"}`;
	const target = check.target;
	if (!target) return "Using the control";
	const where = target.dialog ? ` in the ${target.dialog} dialog` : "";
	const path = [...target.menu, target.name].join(" > ");
	return `Using the ${target.role} "${path}"${where}`;
}

/** Whether `done` comes true within `ms`: long enough for a control to answer a key. */
export async function soon(done: () => boolean | Promise<boolean>, ms = 1_000): Promise<boolean> {
	const deadline = Date.now() + ms;
	for (;;) {
		if (await done()) return true;
		if (Date.now() > deadline) return false;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

/**
 * Waits up to five seconds for `command` among the commands `ran` lists. When it does not come, the
 * failure says what was done and which commands ran instead, so whoever reads it knows what to fix.
 */
export async function expectRuns(
	ran: () => string[] | Promise<string[]>,
	command: string,
	how: string,
): Promise<void> {
	const deadline = Date.now() + 5_000;
	let seen: string[] = [];
	for (;;) {
		seen = await ran();
		if (seen.includes(command)) return;
		if (Date.now() > deadline) break;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	const instead = seen.length > 0 ? `it ran ${[...new Set(seen)].join(", ")}` : "it ran no command";
	throw new Error(`${how} did not run ${command} within 5 seconds: ${instead}`);
}

interface CommandsResponse {
	ok: boolean;
	result?: string[];
	error?: string;
}

/**
 * The commands a native build implements, asked of its headless binary. Rejects when the binary
 * does not start, exits, answers with something else or does not answer within `timeout` ms, and
 * ends the binary whichever happens.
 */
export async function headlessCommands(binary: string, timeout = 10_000): Promise<string[]> {
	const child = spawn(binary, [], { stdio: "pipe" });
	const lines = createInterface({ input: child.stdout });
	const answer = new Promise<string[]>((resolve, reject) => {
		lines.once("line", (line) => {
			try {
				const response = JSON.parse(line) as CommandsResponse;
				if (response.ok) resolve(response.result ?? []);
				else reject(new Error(response.error));
			} catch {
				const start = line.slice(0, 200);
				reject(new Error(`the headless binary wrote a line that is not a response: ${start}`));
			}
		});
		child.once("exit", () => reject(new Error("the headless binary exited")));
		// A binary that is not built yet fails to start, and the write to it fails with it.
		child.on("error", reject);
		child.stdin.on("error", reject);
	});
	child.stdin.write(`${JSON.stringify({ id: 1, op: "commands" })}\n`);
	try {
		const commands = await within(answer, timeout);
		if (commands === null) {
			throw new Error(`the headless binary did not answer within ${timeout} ms`);
		}
		return commands;
	} finally {
		lines.close();
		child.kill("SIGKILL");
	}
}
