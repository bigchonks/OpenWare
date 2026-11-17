import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { parse } from "yaml";
import type { Project } from "./manifests.ts";

/**
 * Build output and installed packages, skipped only where the build tools put them. A folder with
 * one of these names anywhere else is listed like any other, so its files need a role.
 */
const SKIPPED_DIRS = [
	/^tools\/[^/]+\/(?:node_modules|dist|target)$/,
	/^tools\/[^/]+\/crates\/[^/]+\/(?:pkg|target)$/,
];

/** The nearest directory at or above `start` that holds structure.yaml. */
export function findRoot(start: string): string {
	let dir = start;
	while (!existsSync(join(dir, "structure.yaml"))) {
		const parent = dirname(dir);
		if (parent === dir) throw new Error(`No structure.yaml found at or above ${start}`);
		dir = parent;
	}
	return dir;
}

export function toPosix(path: string): string {
	return path.split(sep).join("/");
}

function isSkipped(name: string, path: string): boolean {
	return name === ".git" || SKIPPED_DIRS.some((pattern) => pattern.test(path));
}

export interface ToolEntries {
	files: string[];
	/** Symbolic links, to files or folders. They are listed, never followed. */
	links: string[];
}

function walk(root: string, dir: string, out: ToolEntries): void {
	for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
		const path = dir === "" ? entry.name : `${dir}/${entry.name}`;
		if (entry.isDirectory()) {
			if (!isSkipped(entry.name, path)) walk(root, path, out);
		} else if (entry.isFile()) {
			out.files.push(path);
		} else if (entry.isSymbolicLink()) {
			out.links.push(path);
		}
	}
}

function gitIgnored(root: string, paths: string[]): Set<string> {
	if (paths.length === 0) return new Set();
	const result = spawnSync("git", ["check-ignore", "--stdin"], {
		cwd: root,
		input: paths.join("\n"),
		encoding: "utf8",
	});
	if (result.status !== 0) return new Set();
	return new Set(result.stdout.split("\n").filter((line) => line !== ""));
}

/**
 * Every file and symbolic link under tools/, relative to the root with forward slashes. Skips
 * each tool's own node_modules, dist and target folders, each crate's pkg and target folders, and
 * anything git ignores.
 */
export function listToolEntries(root: string): ToolEntries {
	const found: ToolEntries = { files: [], links: [] };
	if (!existsSync(join(root, "tools"))) return found;
	walk(root, "tools", found);
	const ignored = gitIgnored(root, [...found.files, ...found.links]);
	const kept = (paths: string[]) => paths.filter((path) => !ignored.has(path)).sort();
	return { files: kept(found.files), links: kept(found.links) };
}

/** Every regular file under tools/, as listToolEntries finds them. */
export function listToolFiles(root: string): string[] {
	return listToolEntries(root).files;
}

export function relativePath(root: string, path: string): string {
	return toPosix(relative(root, path));
}

/** The projects in product/projects.yaml, unvalidated. loadRegistry reports problems with the file. */
export function readProjects(root: string): Project[] {
	const data = parse(readFileSync(join(root, "product/projects.yaml"), "utf8")) as {
		projects?: Project[];
	} | null;
	return data?.projects ?? [];
}
