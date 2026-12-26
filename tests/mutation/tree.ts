import { execFileSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Place } from "./backend.ts";
import { changedChild, changedSupport } from "./support.ts";

// The work tree: a copy of the repository as it is now, with the tool under test from the git
// repository and ref it is given.

export const ROOT = realpathSync(fileURLToPath(new URL("../..", import.meta.url)));

/** Where the tool under test comes from: a git repository on this machine, and a commit of it. */
export interface Source {
	repository: string;
	commit: string;
}

const BIG = { maxBuffer: 1024 ** 3 };

function git(repository: string, ...args: string[]): Buffer {
	return execFileSync("git", ["-C", repository, ...args], BIG);
}

export function commitOf(repository: string, ref: string): string {
	return git(repository, "rev-parse", "--verify", `${ref}^{commit}`).toString().trim();
}

/** Copies the owner's files: everything git knows or would add, apart from the vendored crates and the tool. */
function copyFiles({ tree, tool }: Place): void {
	const known = git(ROOT, "ls-files", "-z", "--cached", "--others", "--exclude-standard");
	const skipped = ["vendor/", `${tool}/`];
	for (const file of known.toString().split("\0")) {
		const from = join(ROOT, file);
		if (file === "" || skipped.some((folder) => file.startsWith(folder)) || !existsSync(from))
			continue;
		mkdirSync(dirname(join(tree, file)), { recursive: true });
		cpSync(from, join(tree, file));
	}
}

/**
 * Gives the tree the installed packages. A tool's process may read only the tree, so links out of
 * it do not work, and the packages are over a gigabyte, so the tree gets hard links to their files.
 * The folders are new, so a file made in the tree stays there, and nothing here changes a
 * package's file in place. The caches beside the packages, whose names start with a dot, are left
 * out because Vite and Vitest do rewrite those.
 */
function linkPackages({ tree, tool }: Place): void {
	const packages = readdirSync(join(ROOT, "packages")).map((name) => `packages/${name}`);
	for (const folder of ["", "tests", tool, ...packages]) {
		const from = join(ROOT, folder, "node_modules");
		if (!existsSync(from)) continue;
		const to = join(tree, folder, "node_modules");
		mkdirSync(to, { recursive: true });
		const names = readdirSync(from).filter((name) => !name.startsWith(".") || name === ".pnpm");
		// Relative links between packages are kept as they are, so they lead to the tree's own.
		for (const name of names) execFileSync("cp", ["-al", join(from, name), to]);
	}
}

/** Puts the tool as its author wrote it into the tree, in place of what is there. */
export function placeTool({ tree, tool }: Place, { repository, commit }: Source): void {
	const folder = join(tree, tool);
	if (existsSync(folder)) {
		for (const name of readdirSync(folder)) {
			if (name !== "node_modules") rmSync(join(folder, name), { recursive: true });
		}
	}
	const archive = git(repository, "archive", commit, tool);
	execFileSync("tar", ["-x", "-C", tree], { input: archive });
}

/** Where the runs keep their temporary files, so a run that is ended leaves none elsewhere. */
export function temporary({ state }: Place): string {
	return join(state, "tmp");
}

/** Makes the work tree, whose test support lets a run choose the bug. */
export function makeTree(place: Place, source: Source): void {
	mkdirSync(place.tree, { recursive: true });
	mkdirSync(temporary(place), { recursive: true });
	copyFiles(place);
	linkPackages(place);
	placeTool(place, source);
	const support = join(place.tree, "tests/harness/validation.ts");
	writeFileSync(support, changedSupport(readFileSync(support, "utf8"), place.state));
	const child = join(place.tree, "tests/harness/headless-child.ts");
	writeFileSync(child, changedChild(readFileSync(child, "utf8")));
}

/** Writes the spec's settings for the tests that read them, as the harness does before a run. */
export function writeSettings(tree: string, project: string, file: string): void {
	const program = [
		"import json, sys",
		"from pathlib import Path",
		"from openware_shared.spec import load_spec",
		"print(json.dumps(load_spec(Path(sys.argv[1]), sys.argv[2]).settings()))",
	].join("\n");
	const python = join(ROOT, "subnet/.venv/bin/python");
	writeFileSync(file, execFileSync(python, ["-B", "-c", program, tree, project], BIG));
}
