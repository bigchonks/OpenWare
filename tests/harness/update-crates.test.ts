import { spawnSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// scripts/update-crates.sh in a tree of its own, with stand-ins for what it calls: "cargo" notes
// where it ran, under which toolchain and with which arguments, and "rustup" names the toolchain a
// rust-toolchain.toml in the folder it is asked from chooses, or the machine's default.

const SCRIPT = join(import.meta.dirname, "../../scripts/update-crates.sh");
const CARGO = `#!/bin/sh
printf '%s\\n%s\\n%s\\n' "$PWD" "$RUSTUP_TOOLCHAIN" "$*" >>"$FAKE_CARGO_CALLS"
`;
const RUSTUP = `#!/bin/sh
if [ -f rust-toolchain.toml ]; then
	echo "1.90.0-x86_64-unknown-linux-gnu (overridden by '$PWD/rust-toolchain.toml')"
else
	echo "stable-x86_64-unknown-linux-gnu (default)"
fi
`;

interface Call {
	readonly folder: string;
	readonly toolchain: string;
	readonly arguments: string;
}

const runs = process.platform !== "win32" && spawnSync("bash", ["--version"]).status === 0;

// Made when Openware runs, so a machine that skips it is left nothing.
let home: string;
let root: string;
let scratch: string;
let calls: string;

function executable(path: string, text: string): void {
	writeFileSync(path, text);
	chmodSync(path, 0o755);
}

function runScript() {
	return spawnSync("bash", [join(root, "scripts/update-crates.sh")], {
		env: {
			...process.env,
			FAKE_CARGO_CALLS: calls,
			TMPDIR: scratch,
			PATH: `${join(home, "bin")}:${process.env.PATH ?? ""}`,
		},
		encoding: "utf8",
	});
}

function cargoCalls(): Call[] {
	const lines = readFileSync(calls, "utf8").trimEnd().split("\n");
	const found: Call[] = [];
	for (let at = 0; at < lines.length; at += 3) {
		found.push({
			folder: lines[at] ?? "",
			toolchain: lines[at + 1] ?? "",
			arguments: lines[at + 2] ?? "",
		});
	}
	return found;
}

describe.skipIf(!runs)("scripts/update-crates.sh", () => {
	beforeAll(() => {
		home = realpathSync(mkdtempSync(join(tmpdir(), "openware-update-crates-")));
		root = join(home, "tree");
		scratch = join(home, "scratch");
		calls = join(home, "cargo-calls.txt");
		for (const folder of ["tree/scripts", "tree/.cargo", "scratch", "bin"]) {
			mkdirSync(join(home, folder), { recursive: true });
		}
		copyFileSync(SCRIPT, join(root, "scripts/update-crates.sh"));
		writeFileSync(join(root, ".cargo/config.toml"), "[net]\noffline = true\n");
		writeFileSync(join(root, "rust-toolchain.toml"), '[toolchain]\nchannel = "1.90.0"\n');
		executable(join(home, "bin/cargo"), CARGO);
		executable(join(home, "bin/rustup"), RUSTUP);
	});
	afterAll(() => rmSync(home, { recursive: true, force: true }));

	it("updates the lock file, then the vendored crates, from outside the repository", () => {
		const run = runScript();
		expect(run.stderr).toBe("");
		expect(run.status).toBe(0);

		const manifest = join(root, "Cargo.toml");
		const [update, vendor, ...others] = cargoCalls();
		expect(others).toEqual([]);
		expect(update?.arguments).toBe(`update --workspace --manifest-path ${manifest}`);
		expect(vendor?.arguments).toBe(
			`vendor --quiet --locked --manifest-path ${manifest} ${join(root, "vendor")}`,
		);
		for (const call of [update, vendor]) {
			// Cargo reads its config from the folder it runs in and the ones above it.
			expect(call?.folder.startsWith(`${scratch}/`)).toBe(true);
			expect(call?.toolchain).toBe("1.90.0-x86_64-unknown-linux-gnu");
		}
	});

	it("removes the folder it worked in", () => {
		expect(runScript().status).toBe(0);
		expect(readdirSync(scratch)).toEqual([]);
	});
});
