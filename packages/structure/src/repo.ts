import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { parse } from "yaml";
import type { Project } from "./manifests.ts";

const SKIPPED_DIRS = new Set(["node_modules", "dist", "target", ".git"]);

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

function isCratePkg(path: string): boolean {
	return /^tools\/[^/]+\/crates\/[^/]+\/pkg$/.test(path);
}

function walk(root: string, dir: string, out: string[]): void {
	for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
		const path = dir === "" ? entry.name : `${dir}/${entry.name}`;
		if (entry.isDirectory()) {
			if (!SKIPPED_DIRS.has(entry.name) && !isCratePkg(path)) walk(root, path, out);
		} else if (entry.isFile()) {
			out.push(path);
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
 * Every file under tools/, relative to the root with forward slashes. Skips node_modules, dist,
 * generated crate pkg/ folders and anything git ignores.
 */
export function listToolFiles(root: string): string[] {
	if (!existsSync(join(root, "tools"))) return [];
	const files: string[] = [];
	walk(root, "tools", files);
	const ignored = gitIgnored(root, files);
	return files.filter((file) => !ignored.has(file)).sort();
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
