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
