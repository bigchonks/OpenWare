import { execFile } from "node:child_process";
import { appendFileSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Backend, Mutant, Place } from "./backend.ts";
import { instrumented, type Switches } from "./mutate.ts";
import { ROOT } from "./tree.ts";

// The backend for native tools, which are written in Rust. The program in rust/ lists the bugs, the
// crate in switch/ answers which one is on, and Cargo builds the headless binary: once as its
// author wrote it, and then with every bug behind its switch. Only the compiler knows whether a bug
// fits the types around it, so the bugs it complains about are taken out until the rest compiles.
//
// A file is read here as latin1, one letter for each byte, because Cargo and rust/ count in bytes.

/** The memory a tool with a bug may take, in megabytes, as in the damaged-file tests: it may keep on taking more, and the machine has other work. */
const MEMORY_MB = 1536;
/** More bugs than this do not fit in switch/src/lib.rs. */
const MOST = 2 ** 18;
/** How often the bugs the compiler complains about are taken out before the run gives up. */
const MOST_BUILDS = 30;

const ON = "::openware_mutation::on";
/** The compiler refuses a number it can tell is too large, or a division by 0. Here those are bugs like any other. */
const LENIENT =
	"#![allow(warnings, arithmetic_overflow, overflowing_literals, unconditional_panic)] ";

/** The comment ends the switch, so that a place in the file can be told to be inside it. */
const RUST: Switches = {
	instead(inner, bugs) {
		const cases = bugs.map(({ id, text }) => `if ${ON}(${id}) { ${text} } else `);
		return `(${cases.join("")}{ ${inner} }/*${bugs[0]?.id}*/)`;
	},
	unless: (inner, id) => `if !${ON}(${id}) { ${inner} }/*${id}*/`,
};

const asBytes = (text: string): string => Buffer.from(text, "utf8").toString("latin1");
const asText = (bytes: string): string => Buffer.from(bytes, "latin1").toString("utf8");

/**
 * A run's build folder. It is beside the tree, so a new tree does not need the crates built again.
 * Compiled crates are never taken from another checkout: Cargo writes into what it finds there.
 */
function builds({ state }: Place): string {
	return join(state, "target");
}

/** The script that starts the headless binary with a limit on its memory. */
function starter({ state }: Place): string {
	return join(state, "headless.sh");
}

/** Where Cargo works: in the folder of a package, with the vendored crates in `crates`, building into `target`. */
interface Work {
	folder: string;
	crates: string;
	target: string;
}

/** Runs Cargo. Gives what it printed and whether it succeeded, and shows its progress. */
function cargo(
	{ folder, crates, target }: Work,
	args: readonly string[],
): Promise<[string, boolean]> {
	const env = {
		CARGO_BUILD_JOBS: "2",
		// The build is thrown away, so it keeps nothing that only helps a person who works on the
		// tool. That is most of its size.
		CARGO_PROFILE_DEV_DEBUG: "0",
		CARGO_INCREMENTAL: "0",
		...process.env,
		CARGO_TARGET_DIR: target,
	};
	const source = `source.vendored-sources.directory=${JSON.stringify(crates)}`;
	return new Promise((resolve) => {
		const options = { cwd: folder, env, maxBuffer: 1024 ** 3 };
		const child = execFile("cargo", ["--config", source, ...args], options, (error, stdout) => {
			process.off("exit", stop);
			resolve([stdout, error === null]);
		});
		const stop = () => child.kill();
		process.on("exit", stop);
		child.stderr?.pipe(process.stderr);
	});
}

/** Builds the headless binary. Gives the compiler's messages, one line of JSON each, and whether it worked. */
async function buildTool(place: Place): Promise<[string, boolean]> {
	const { tree, tool } = place;
	const folder = join(tree, tool);
	// Cargo builds again what is newer than its last build, and the tool's files from Git are not.
	const now = new Date();
	utimesSync(join(folder, "src/lib.rs"), now, now);
	const work = { folder, crates: join(ROOT, "target/native-vendor"), target: builds(place) };
	return await cargo(work, ["build", "--bin=headless", "--message-format=json"]);
}

async function build(place: Place): Promise<void> {
	const [messages, worked] = await buildTool(place);
	if (!worked) throw new Error(`The tool does not build:\n${problemsIn(messages).map(said)}`);
	const binary = join(builds(place), "debug/headless");
	const script = `#!/bin/sh\nulimit -d ${MEMORY_MB * 1024}\nexec '${binary}' "$@"\n`;
	writeFileSync(starter(place), script, { mode: 0o755 });
}

type Listed = Omit<Mutant, "id" | "original">;

/** Every bug rust/ finds in the tool, those that do not compile included. */
async function list(place: Place): Promise<Mutant[]> {
	const { tree, tool } = place;
	const folder = join(tree, tool);
	const program = {
		folder: join(tree, "tests/mutation/rust"),
		crates: join(ROOT, "vendor"),
		// Not the tool's, as Cargo would build the crates that both use again and again.
		target: join(place.state, "target-rust"),
	};
	const [listed, worked] = await cargo(program, ["run", "--quiet", "--", folder]);
	if (!worked) throw new Error("The bugs of the tool could not be listed");
	const lines = listed.split("\n").filter((line) => line !== "");
	if (lines.length >= MOST) throw new Error(`${lines.length} bugs are more than switch/ can hold`);
	const sources = new Map<string, string>();
	return lines.map((line, index) => {
		const bug = JSON.parse(line) as Listed;
		const source = sources.get(bug.file) ?? readFileSync(join(folder, bug.file), "latin1");
		sources.set(bug.file, source);
		const original = asText(source.slice(bug.start, bug.end));
		return { id: index + 1, ...bug, file: join(tool, bug.file), original };
	});
}

/** A part of a file the compiler points at. */
interface Span {
	file_name: string;
	byte_start: number;
	byte_end: number;
	is_primary: boolean;
}

interface Problem {
	level: string;
	rendered: string;
	spans: Span[];
}

function said({ rendered }: Problem): string {
	return rendered;
}

/** The compiler's errors in what Cargo printed. */
function problemsIn(messages: string): Problem[] {
	return messages.split("\n").flatMap((line) => {
		if (!line.startsWith("{")) return [];
		const { reason, message } = JSON.parse(line) as { reason: string; message: Problem };
		return reason === "compiler-message" && message.level === "error" ? [message] : [];
	});
}

/** Where a bug is in a file with switches: all of its switch, which other bugs may share, and its own text. */
interface Site {
	id: number;
	all: [number, number];
	own: [number, number];
}

function sites(file: string, bugs: readonly Mutant[]): Site[] {
	let first: Mutant | undefined;
	return bugs.map((bug) => {
		if (first?.start !== bug.start || first.end !== bug.end) first = bug;
		const call = (id: number) => file.indexOf(`${ON}(${id})`);
		const text = call(bug.id) + `${ON}(${bug.id}) { `.length;
		const own = bug.text === "" ? 0 : asBytes(bug.text).length;
		return {
			id: bug.id,
			all: [call(first.id) - "(if ".length, file.indexOf(`/*${first.id}*/`)],
			own: [text, text + own],
		};
	});
}

const holds = ([start, end]: readonly number[], [from, to]: readonly number[]): boolean =>
	(start ?? 0) <= (from ?? 0) && (to ?? 0) <= (end ?? 0);

/**
 * The bugs behind an error at `place`: the one whose text it is in, otherwise the outermost
 * switches inside it, otherwise the innermost switch around it.
 */
export function blamed(places: readonly Site[], place: [number, number]): number[] {
	const own = places.filter((site) => site.own[0] < site.own[1] && holds(site.own, place));
	if (own.length > 0) return own.map(({ id }) => id);
	const size = ({ all: [start, end] }: Site) => end - start;
	const inside = places.filter(({ all }) => holds(place, all));
	const outermost = inside.filter(
		(site) => !inside.some((other) => size(other) > size(site) && holds(other.all, site.all)),
	);
	if (outermost.length > 0) return outermost.map(({ id }) => id);
	const around = places.filter(({ all }) => holds(all, place));
	const smallest = Math.min(...around.map(size));
	return around.filter((site) => size(site) === smallest).map(({ id }) => id);
}

/** Writes the files of `mutants` with their switches, and gives the text of each. */
function write(
	{ tree }: Place,
	sources: ReadonlyMap<string, string>,
	mutants: readonly Mutant[],
): Map<string, string> {
	const byFile = Map.groupBy(mutants, ({ file }) => file);
	const written = [...sources].map(([file, source]): [string, string] => {
		const bugs = (byFile.get(file) ?? []).map((bug) => ({ ...bug, text: asBytes(bug.text) }));
		const text = LENIENT + instrumented(source, bugs, RUST);
		writeFileSync(join(tree, file), text, "latin1");
		return [file, text];
	});
	return new Map(written);
}

/** The bugs of `mutants` that the compiler's errors are about. */
function culprits(
	problems: readonly Problem[],
	written: ReadonlyMap<string, string>,
	mutants: readonly Mutant[],
	tool: string,
): Set<number> {
	const byFile = Map.groupBy(mutants, ({ file }) => file);
	const known = new Map<string, Site[]>();
	const sitesOf = (file: string) => {
		const found = known.get(file) ?? sites(written.get(file) ?? "", byFile.get(file) ?? []);
		known.set(file, found);
		return found;
	};
	const behind = (spans: readonly Span[]) =>
		spans.flatMap(({ file_name, byte_start, byte_end }) =>
			blamed(sitesOf(join(tool, file_name)), [byte_start, byte_end]),
		);
	return new Set(
		problems.flatMap(({ spans }) => {
			const main = behind(spans.filter((span) => span.is_primary));
			return main.length > 0 ? main : behind(spans);
		}),
	);
}

/** Makes the tool use the crate in switch/, which alone is compiled for speed. */
const WITH_SWITCHES = `
[dependencies.openware-mutation]
path = "../../tests/mutation/switch"

[profile.dev.package.openware-mutation]
opt-level = 3
`;

async function instrument(place: Place): Promise<Mutant[]> {
	const { tree, tool } = place;
	let mutants = await list(place);
	const all = mutants.length;
	const files = new Set(mutants.map(({ file }) => file));
	const sources = new Map(
		[...files].map((file) => [file, readFileSync(join(tree, file), "latin1")]),
	);
	appendFileSync(join(tree, tool, "Cargo.toml"), WITH_SWITCHES);
	for (let builds = 0; builds < MOST_BUILDS; builds += 1) {
		const written = write(place, sources, mutants);
		const [messages, built] = await buildTool(place);
		if (built) {
			console.log(`Left out ${all - mutants.length} of ${all} bugs, which do not compile`);
			return mutants;
		}
		const problems = problemsIn(messages);
		const wrong = culprits(problems, written, mutants, tool);
		if (wrong.size === 0) {
			throw new Error(`The switches do not compile:\n${problems.map(said).join("\n")}`);
		}
		mutants = mutants.filter(({ id }) => !wrong.has(id));
	}
	throw new Error(`The switches still do not compile after ${MOST_BUILDS} builds`);
}

export const native: Backend = {
	build,
	instrument,
	environment: (place) => ({ OPENWARE_HEADLESS: starter(place) }),
};
