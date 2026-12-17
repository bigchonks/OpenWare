import { spawnSync } from "node:child_process";
import {
	copyFileSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readlinkSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// scripts/native-vendor.sh in a tree of its own with one native tool, as the harness image runs
// it: OPENWARE_NATIVE_VENDOR names a filled folder, so nothing is fetched.

const SCRIPT = join(import.meta.dirname, "../../scripts/native-vendor.sh");
const runs = process.platform !== "win32" && spawnSync("bash", ["--version"]).status === 0;

let root: string;
let image: string;
let dest: string;

function vendor() {
	const run = spawnSync("bash", [join(root, "scripts/native-vendor.sh")], {
		env: { ...process.env, OPENWARE_NATIVE_VENDOR: image },
		encoding: "utf8",
	});
	expect(run.stderr).toBe("");
	expect(run.status).toBe(0);
}

/** The stamp the script writes for the tree's lockfiles. */
function stamp(): string {
	const locks = ["tools/demo/Cargo.lock", "packages/native-sdk/Cargo.lock"].map((file) =>
		join(root, file),
	);
	return spawnSync("bash", ["-c", 'cat "$@" | sha256sum | cut -d" " -f1', "_", ...locks], {
		encoding: "utf8",
	}).stdout.trim();
}

describe.runIf(runs)("native-vendor.sh", () => {
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "native-vendor-"));
		image = join(root, "image-vendor");
		dest = join(root, "target/native-vendor");
		for (const folder of ["scripts", "tools/demo", "packages/native-sdk", "image-vendor"])
			mkdirSync(join(root, folder), { recursive: true });
		copyFileSync(SCRIPT, join(root, "scripts/native-vendor.sh"));
		for (const crate of ["tools/demo", "packages/native-sdk"]) {
			writeFileSync(join(root, crate, "Cargo.toml"), "[package]\n");
			writeFileSync(join(root, crate, "Cargo.lock"), `# ${crate}\n`);
		}
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	it("links the image's crates when the tree has none", () => {
		vendor();
		expect(readlinkSync(dest)).toBe(image);
	});

	it("keeps crates the tree already fetched for its lockfiles", () => {
		mkdirSync(dest, { recursive: true });
		writeFileSync(join(dest, ".lockfiles"), `${stamp()}\n`);
		vendor();
		expect(lstatSync(dest).isDirectory()).toBe(true);
		expect(existsSync(join(dest, "native-vendor"))).toBe(false);
	});

	it("replaces crates fetched for other lockfiles, and an earlier link", () => {
		mkdirSync(dest, { recursive: true });
		writeFileSync(join(dest, ".lockfiles"), "an older stamp\n");
		vendor();
		expect(readlinkSync(dest)).toBe(image);

		rmSync(dest);
		symlinkSync(join(root, "somewhere else"), dest);
		vendor();
		expect(readlinkSync(dest)).toBe(image);
	});
});
