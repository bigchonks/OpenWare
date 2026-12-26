import { type ChildProcess, fork } from "node:child_process";
import { once } from "node:events";
import { closeSync, openSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

/**
 * One run of one test file, as a validator runs it, or of several. Several share one test process,
 * which saves starting it for each; the tool still gets a new process for each file, unless
 * `shared` says one for all.
 */
export interface Run {
	files: readonly string[];
	shared?: boolean;
	/** The tests to leave out: those that fail without any bug. */
	skip: readonly string[];
	env: Readonly<Record<string, string>>;
	stopAtFailure: boolean;
	/** The folder where the tool notes the switches it passes, for each test file apart (`reachFile`). */
	reach?: string;
}

/** What a test file gave. */
export interface FileTold {
	/** The outcome of each of its tests that ran, by name. */
	outcomes: Record<string, "passed" | "failed">;
	/** How long those tests took together. */
	seconds: number;
}

/** What a run gave. */
export interface Told {
	/** What each file gave, by its path. */
	files: Record<string, FileTold>;
	/** The first failure. The test is empty when a file or the process failed instead of a test. */
	failure?: { file: string; test: string; message: string };
	/** Why the lane itself could not do the run, which says nothing about the tool. */
	fault?: string;
	/** Whether a test, or the whole run, took longer than it may. */
	late?: boolean;
	seconds: number;
}

/** Whether a run went through with every test passed. */
export function isClean({ failure, fault, late }: Told): boolean {
	return failure === undefined && fault === undefined && !late;
}

/** Where a run with the folder `reach` has what the tool noted during `file`. */
export function reachFile(reach: string, file: string): string {
	return join(reach, `reach-${file.replaceAll("/", "-")}.txt`);
}

/** A process that runs test files one at a time (lane.ts), started when it is first needed. */
export class Lane {
	private readonly tree: string;
	private readonly env: Readonly<Record<string, string>>;
	private readonly log: string;
	private child: ChildProcess | undefined;

	/** `log` is the file that gets whatever the lane prints. */
	constructor(tree: string, env: Readonly<Record<string, string>>, log: string) {
		this.tree = tree;
		this.env = env;
		this.log = log;
	}

	private async started(): Promise<ChildProcess> {
		if (this.child?.connected) return this.child;
		this.close();
		const log = openSync(this.log, "a");
		// Its own process group, so ending the group ends the tests and the tool as well.
		const child = fork(join(this.tree, "tests/mutation/lane.ts"), [], {
			cwd: this.tree,
			env: { ...process.env, ...this.env },
			detached: true,
			stdio: ["ignore", log, log, "ipc"],
		});
		closeSync(log);
		this.child = child;
		const ready = await Promise.race([once(child, "message"), once(child, "exit")]);
		if (ready[0] !== "ready") throw new Error(`A test process did not start; see ${this.log}`);
		return child;
	}

	/** Does one run, for at most `limit` seconds. */
	async run(run: Run, limit: number): Promise<Told> {
		const child = await this.started();
		const stop = new AbortController();
		const { signal } = stop;
		const answer = Promise.race([
			once(child, "message", { signal }).then(([told]) => told as Told),
			once(child, "exit", { signal }).then(() => ({ fault: "the test process ended" })),
			wait(limit * 1000, { late: true }, { signal }),
		]);
		child.send(run);
		const told = await answer.finally(() => stop.abort());
		if ("files" in told) return told;
		this.close();
		return { files: {}, seconds: limit, ...told };
	}

	/** Ends the process and everything it started. */
	close(): void {
		const pid = this.child?.pid;
		this.child = undefined;
		if (pid === undefined) return;
		try {
			process.kill(-pid, "SIGKILL");
		} catch {
			// It had already ended.
		}
	}
}

/** Does `work` for each of `items`, one at a time in each lane, in order. */
export async function inLanes<T>(
	lanes: readonly Lane[],
	items: readonly T[],
	work: (lane: Lane, item: T) => Promise<void>,
): Promise<void> {
	const waiting = [...items];
	await Promise.all(
		lanes.map(async (lane) => {
			for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) {
				await work(lane, item);
			}
		}),
	);
}
