// What the mutation tester needs to know about the language a tool is written in. Everything else,
// such as the work tree, the test runs, the sample and the report, is the same for every tool.
//
// A backend puts every small bug it can think of into one copy of the tool, each behind a switch
// that is off. The environment variable MUTANT names the one bug that is on, by its number, so no
// bug needs a build of its own. While the variable REACH names a file, the tool appends the number
// of each switch it passes to that file, one per line and once per process, which says which bugs
// a test can notice at all.
//
// A headless process of a browser tool gets both variables from the changed test support in the
// work tree (support.ts). A native tool's binary inherits them from the test, so its backend only
// has to read them.

/** Names the bug that is on in a test run. Without it, or at 0, the tool works as written. */
export const MUTANT = "OPENWARE_MUTANT";
/** Names the file the tool notes the switches it passes in. */
export const REACH = "OPENWARE_REACH";

/** The longest one test may take, in milliseconds, unless the test itself says. The changed test support reads it. */
export const TEST_TIMEOUT = "OPENWARE_TEST_TIMEOUT";

/** One small bug: `text` in place of the source between `start` and `end`. */
export interface Mutant {
	/** Its number, from 1, the same on every run over the same source. */
	id: number;
	/** What kind of bug it is, in words. */
	kind: string;
	/** The file, from the root of the repository, and where in it the bug is. */
	file: string;
	line: number;
	column: number;
	start: number;
	end: number;
	/** The source it replaces, and what it puts there: nothing for a statement it skips. */
	original: string;
	text: string;
}

/** A tool in its work tree. */
export interface Place {
	/** The work tree: a copy of the repository that the run may change. */
	tree: string;
	/** A folder beside the tree for what a run keeps, which the tool's process may also write to. */
	state: string;
	/** The tool's folder, from the root of the repository, such as tools/press. */
	tool: string;
}

export interface Backend {
	/** Makes the tool as its author wrote it ready to run, such as by building it. */
	build(place: Place): Promise<void>;
	/** Changes the tool in the work tree into the copy with every bug behind its switch, ready to run, and lists the bugs. */
	instrument(place: Place): Promise<Mutant[]>;
	/** What the test runs need in their environment beside what the harness sets. */
	environment(place: Place): Record<string, string>;
}
