import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const KNIP_CONFIG = "packages/structure/knip.json";

function run(command: string, args: string[], cwd: string, env = process.env): number {
	const result = spawnSync(command, args, { cwd, env, stdio: "inherit" });
	if (result.error !== undefined) throw result.error;
	return result.status ?? 1;
}

/** The tools with a package.json. Native tools have none, so knip has nothing to check there. */
function packageToolDirs(root: string): string[] {
	const tools = join(root, "tools");
	if (!existsSync(tools)) return [];
	return readdirSync(tools, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && existsSync(join(tools, entry.name, "package.json")))
		.map((entry) => `tools/${entry.name}`);
}

/**
 * Runs knip over every tool, or those in `tools`, such as tools/press, for unused files and exports
 * and unlisted packages. Returns the exit code.
 */
export function runKnip(root: string, json: boolean, tools: string[] = []): number {
	const bin = join(dirname(fileURLToPath(import.meta.resolve("knip"))), "../bin/knip.js");
	const chosen = packageToolDirs(root).filter((dir) => tools.length === 0 || tools.includes(dir));
	const workspaces = chosen.flatMap((dir) => ["--workspace", dir]);
	if (workspaces.length === 0) return 0;
	const reporter = json ? ["--reporter", "json"] : [];
	const args = [
		bin,
		"--config",
		KNIP_CONFIG,
		"--no-progress",
		"--no-config-hints",
		...workspaces,
		...reporter,
	];
	return run(process.execPath, args, root);
}

/** Cargo from PATH, or from ~/.cargo/bin when rustup has not put it on PATH. */
export function cargoBinary(): string {
	const local = join(homedir(), ".cargo/bin/cargo");
	const onPath = spawnSync("cargo", ["--version"], { stdio: "ignore" });
	return onPath.error === undefined || !existsSync(local) ? "cargo" : local;
}

/** Runs Clippy with warnings as errors and checks Rust formatting. Returns the exit code. */
export function runRustChecks(root: string): number {
	const cargo = cargoBinary();
	const path = cargo === "cargo" ? process.env.PATH : `${dirname(cargo)}:${process.env.PATH ?? ""}`;
	const env = { ...process.env, PATH: path };
	const clippy = run(
		cargo,
		["clippy", "--workspace", "--all-targets", "--", "-D", "warnings"],
		root,
		env,
	);
	const fmt = run(cargo, ["fmt", "--all", "--check"], root, env);
	return clippy !== 0 ? clippy : fmt;
}
