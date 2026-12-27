import { readdirSync, readFileSync } from "node:fs";
import { TestRunner } from "vitest";

// How much processor time each command of a tool takes. The harness compares it with main's
// (docs/harness.md#speed). It is read from the system, about the tool's process and from outside it,
// so nothing the tool does in its process changes the reading, and unlike time on the clock it
// hardly grows when other work shares the machine.

/** For a command: how often it ran, its processor time in milliseconds in all, and its longest run's. */
type Use = [calls: number, total: number, longest: number];

declare module "vitest" {
	interface TaskMeta {
		/** The processor time of each command the test ran, and under "" what fell outside them. */
		speed?: Record<string, Use>;
	}
}

/** Linux counts a process's time in hundredths of a second. */
const TICK_MS = 10;

/**
 * The processor time the process `pid` has used, in milliseconds. The threads that still run are
 * counted to the nanosecond, and the process's own count adds those that have ended. Undefined
 * where the system does not say, as outside Linux.
 */
export function processorTime(pid: number | undefined): number | undefined {
	try {
		const threads = readdirSync(`/proc/${pid}/task`).map((thread) => {
			const [ran = ""] = readFileSync(`/proc/${pid}/task/${thread}/schedstat`, "utf8").split(" ");
			return Number(ran) / 1e6;
		});
		const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
		const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
		const ticks = Number(fields[11]) + Number(fields[12]);
		return Math.max(
			threads.reduce((sum, ran) => sum + ran, 0),
			ticks * TICK_MS,
		);
	} catch {
		return undefined;
	}
}

/**
 * Splits the time of one process among the commands it runs. A command's share lasts until the next
 * one starts or the test ends, so work a tool puts off until after its answer is still the command's.
 */
export class Stopwatch {
	private readonly pid: number | undefined;
	private command = "";
	private since = 0;

	constructor(pid: number | undefined) {
		this.pid = pid;
	}

	/** Ends the running command's share and starts the share of `command`. */
	start(command: string): void {
		const now = processorTime(this.pid);
		if (now === undefined) return;
		const meta = TestRunner.getCurrentTest()?.meta;
		if (meta !== undefined) {
			meta.speed ??= {};
			const ran = Math.max(0, now - this.since);
			const [calls, total, longest] = meta.speed[this.command] ?? [0, 0, 0];
			meta.speed[this.command] = [calls + 1, total + ran, Math.max(longest, ran)];
		}
		this.command = command;
		this.since = now;
	}

	/** Ends the running command's share, as at the end of a test. */
	stop(): void {
		this.start("");
	}
}
