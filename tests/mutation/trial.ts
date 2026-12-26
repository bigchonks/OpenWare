import { MUTANT, type Mutant, TEST_TIMEOUT } from "./backend.ts";
import { isClean, type Lane, type Run, type Told } from "./lanes.ts";
import type { TestFile } from "./prepare.ts";
import { isOwnTest } from "./project.ts";

/** What came of one bug. A line of results.jsonl. */
export interface Result {
	id: number;
	/**
	 * caught: a test that passes without the bug failed, twice. time limit: one took too long, twice.
	 * survived: every test that reaches the bug passed. not run: the test process ended by itself.
	 */
	status: "caught" | "time limit" | "survived" | "not run";
	/** The test that noticed, and why it failed. */
	by?: { file: string; test: string; message: string };
	/** The test files that ran, in order. */
	ran: string[];
	seconds: number;
}

/** The seconds a run with a bug on may take, well over what it takes without one. */
function limit(files: readonly TestFile[]): number {
	return 60 + 5 * files.reduce((total, { seconds }) => total + seconds, 0);
}

/** The milliseconds one test may take: the harness's 20 seconds, or longer in a file that is slow without a bug. */
function testTimeout(files: readonly TestFile[]): number {
	return Math.max(20_000, ...files.map(({ seconds }) => Math.round(4000 * seconds)));
}

/** The files that reach a bug: first those of its own feature, then the quickest. */
export function filesFor(mutant: Mutant, files: readonly TestFile[]): TestFile[] {
	const own = ({ file }: TestFile) => (isOwnTest(file, mutant.file) ? 0 : 1);
	return files
		.filter((each) => each.passing.length > 0 && each.reaches.includes(mutant.id))
		.sort((a, b) => own(a) - own(b) || a.seconds - b.seconds);
}

/** One bug, turned on, and what its runs have given so far. */
class Trial {
	private readonly ran: string[] = [];
	private seconds = 0;
	private readonly lane: Lane;
	private readonly mutant: Mutant;

	constructor(lane: Lane, mutant: Mutant) {
		this.lane = lane;
		this.mutant = mutant;
	}

	result(status: Result["status"], by?: Result["by"]): Result {
		const seconds = Math.round(this.seconds * 10) / 10;
		return {
			id: this.mutant.id,
			status,
			...(by === undefined ? {} : { by }),
			ran: this.ran,
			seconds,
		};
	}

	private async run(files: readonly TestFile[]): Promise<Told> {
		const run: Run = {
			files: files.map(({ file }) => file),
			skip: files.flatMap(({ failing }) => failing),
			env: { [MUTANT]: String(this.mutant.id), [TEST_TIMEOUT]: String(testTimeout(files)) },
			stopAtFailure: true,
			shared: true,
		};
		const told = await this.lane.run(run, limit(files));
		this.seconds += told.seconds;
		return told;
	}

	/**
	 * Runs one file as a validator does, and once more when a test failed, as a validator does too:
	 * only the second failure counts. Gives the bug's result when this file decides it.
	 */
	async alone(each: TestFile): Promise<Result | undefined> {
		const { file } = each;
		const first = await this.run([each]);
		const told = isClean(first) ? first : await this.run([each]);
		this.ran.push(file);
		const { test = "", message = "" } = told.failure ?? {};
		if (told.late) return this.result("time limit", { file, test, message });
		if (told.failure !== undefined) return this.result("caught", { file, test, message });
		if (told.fault === undefined) return undefined;
		return this.result("not run", { file, test, message: told.fault });
	}

	/**
	 * Runs many files in one run, with one process for the tool as well: every file may reach a bug
	 * in code that runs as the tool loads, and a large tool takes seconds to start. Gives the files
	 * still to run alone: none when every test passed, otherwise all of them, the one whose test
	 * failed first.
	 */
	async together(files: readonly TestFile[]): Promise<readonly TestFile[]> {
		const told = await this.run(files);
		if (isClean(told)) {
			this.ran.push(...files.map(({ file }) => file));
			return [];
		}
		const noticed = ({ file }: TestFile) => file === told.failure?.file;
		return [...files.filter(noticed), ...files.filter((each) => !noticed(each))];
	}
}

/**
 * Turns one bug on and runs the test files that reach it, until one notices. The first runs alone,
 * as it notices most bugs. A failure counts only when it comes twice in a file that runs alone.
 */
export async function tried(
	lane: Lane,
	mutant: Mutant,
	files: readonly TestFile[],
): Promise<Result> {
	const trial = new Trial(lane, mutant);
	const [first, ...others] = filesFor(mutant, files);
	const result = first === undefined ? undefined : await trial.alone(first);
	if (result !== undefined) return result;
	const alone = others.length > 1 ? await trial.together(others) : others;
	for (const each of alone) {
		const decided = await trial.alone(each);
		if (decided !== undefined) return decided;
	}
	return trial.result("survived");
}
