import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const TARGET = "wasm32-unknown-unknown";

export interface Crate {
	dir: string;
	name: string;
}

export function crateName(manifest: string): string {
	const pkg = manifest.split(/^\[/m).find((section) => section.startsWith("package]"));
	const name = pkg?.match(/^name\s*=\s*"([^"]+)"/m)?.[1];
	if (name === undefined) throw new Error("Cargo.toml has no [package] name");
	return name;
}

export function findCrates(toolDir: string): Crate[] {
	const cratesDir = join(toolDir, "crates");
	if (!existsSync(cratesDir)) return [];
	return readdirSync(cratesDir)
		.map((entry) => join(cratesDir, entry))
		.filter((dir) => existsSync(join(dir, "Cargo.toml")))
		.map((dir) => ({ dir, name: crateName(readFileSync(join(dir, "Cargo.toml"), "utf8")) }));
}

export function lockedVersion(lockfile: string, pkg: string): string | undefined {
	const pattern = new RegExp(`\\[\\[package\\]\\]\\nname = "${pkg}"\\nversion = "([^"]+)"`);
	return lockfile.match(pattern)?.[1];
}

function bindgenVersion(): string | undefined {
	try {
		return execFileSync("wasm-bindgen", ["--version"], { encoding: "utf8" }).trim().split(" ")[1];
	} catch {
		return undefined;
	}
}

function checkBindgen(): void {
	const wanted = lockedVersion(readFileSync(join(REPO_ROOT, "Cargo.lock"), "utf8"), "wasm-bindgen");
	const installed = bindgenVersion();
	if (wanted !== undefined && installed !== wanted) {
		throw new Error(
			`wasm-bindgen CLI ${installed ?? "is not installed"}; Cargo.lock needs ${wanted}. ` +
				`Run: cargo install wasm-bindgen-cli --version ${wanted} --locked`,
		);
	}
}

/** Compiles each crate under tools/<tool>/crates to WebAssembly and writes the JS wrapper to pkg/. */
export function buildWasm(toolDir: string): Crate[] {
	const crates = findCrates(toolDir);
	if (crates.length === 0) return crates;
	checkBindgen();
	for (const crate of crates) {
		const run = (command: string, args: string[]): void => {
			execFileSync(command, args, { cwd: REPO_ROOT, stdio: "inherit" });
		};
		run("cargo", ["build", "--release", "--locked", "--target", TARGET, "-p", crate.name]);
		const wasm = join(
			REPO_ROOT,
			"target",
			TARGET,
			"release",
			`${crate.name.replaceAll("-", "_")}.wasm`,
		);
		run("wasm-bindgen", [
			"--target",
			"web",
			"--out-name",
			"index",
			"--out-dir",
			join(crate.dir, "pkg"),
			wasm,
		]);
	}
	return crates;
}
