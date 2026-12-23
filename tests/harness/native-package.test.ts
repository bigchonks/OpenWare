import { spawnSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// scripts/native-package.sh in a tree of its own, with stand-ins for what it calls: "cargo" writes
// the program a release build would, holding the public key it was given, or fails when FAKE_CARGO
// is "fails", and vendoring does nothing.

const SCRIPT = join(import.meta.dirname, "../../scripts/native-package.sh");
const CARGO = `#!/bin/sh
[ "$FAKE_CARGO" = fails ] && exit 1
mkdir -p target/native/release && printf 'the program %s' "$OPENWARE_UPDATE_PUBLIC_KEY" >target/native/release/demo-app
`;

interface Download {
	readonly os: string;
	readonly file: string;
	readonly sha256: string;
	readonly signature?: string;
}

const has = (program: string, version: string) => spawnSync(program, [version]).status === 0;
// The script packages for Linux on a Linux x86_64 machine only.
const runs = process.platform === "linux" && process.arch === "x64" && has("bash", "--version");
const PUBLIC_KEY = "ab".repeat(32);

// Made when Openware runs, so a machine that skips it is left nothing.
let root: string;
let dist: string;

function executable(path: string, text: string): void {
	writeFileSync(path, text);
	chmodSync(path, 0o755);
}

function pack(settings: Readonly<Record<string, string>>) {
	const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith("OPENWARE_"));
	const env = {
		...Object.fromEntries(inherited),
		...settings,
		PATH: `${join(root, "bin")}:${process.env.PATH ?? ""}`,
	};
	return spawnSync("bash", [join(root, "scripts/native-package.sh"), "demo", "linux"], {
		env,
		encoding: "utf8",
	});
}

/** A dist folder as an earlier run, or a commit, left it. */
function leaveDist(): void {
	mkdirSync(dist, { recursive: true });
	writeFileSync(join(dist, "downloads.json"), "[]");
	writeFileSync(join(dist, "version.txt"), "999999.999999.999999\n");
	writeFileSync(join(dist, "left-over.txt"), "not a download");
}

describe.skipIf(!runs)("scripts/native-package.sh", () => {
	beforeAll(() => {
		root = mkdtempSync(join(tmpdir(), "openware-native-package-"));
		dist = join(root, "tools/demo/dist");
		for (const folder of ["scripts", "bin", "tools/demo"]) {
			mkdirSync(join(root, folder), { recursive: true });
		}
		copyFileSync(SCRIPT, join(root, "scripts/native-package.sh"));
		writeFileSync(join(root, "scripts/native-vendor.sh"), "");
		writeFileSync(
			join(root, "scripts/native-web.sh"),
			`[ "$FAKE_WEB" = fails ] && exit 1\nmkdir -p "$3/assets"; echo page >"$3/index.html"\n`,
		);
		executable(join(root, "bin/cargo"), CARGO);
		executable(join(root, "bin/rustup"), "#!/bin/sh\n");
		writeFileSync(join(root, "tools/demo/Cargo.toml"), '[package]\nname = "demo-app"\n');
		// As a manifest saved on Windows, with the id quoted: the registry reads the same id from it.
		writeFileSync(join(root, "tools/demo/tool.yaml"), 'id: "demo" # the id\r\nname: Demo\r\n');
	});
	afterAll(() => rmSync(root, { recursive: true, force: true }));

	it("leaves no dist folder when no system could be built", () => {
		leaveDist();
		const run = pack({ FAKE_CARGO: "fails" });
		expect(run.status).toBe(1);
		expect(run.stdout).toContain("linux: the build failed");
		expect(existsSync(dist)).toBe(false);
		expect(existsSync(`${dist}.new`)).toBe(false);
	});

	it("leaves no dist folder when its settings are refused", () => {
		for (const settings of [
			{ OPENWARE_APP_VERSION: "newest" },
			{ OPENWARE_APP_VERSION: "0.1.7", OPENWARE_UPDATE_PUBLIC_KEY: "not hex" },
			{ OPENWARE_UPDATE_PUBLIC_KEY: PUBLIC_KEY },
		]) {
			leaveDist();
			expect(pack(settings).status, JSON.stringify(settings)).toBe(2);
			expect(existsSync(dist)).toBe(false);
		}
	});

	it("compiles the public key in and lists each download unsigned, for the service to sign", () => {
		leaveDist();
		const run = pack({ OPENWARE_APP_VERSION: "0.1.7", OPENWARE_UPDATE_PUBLIC_KEY: PUBLIC_KEY });
		expect(run.stderr).toBe("");
		expect(run.status).toBe(0);
		expect(existsSync(join(dist, "left-over.txt"))).toBe(false);
		expect(readFileSync(join(dist, "version.txt"), "utf8")).toBe("0.1.7\n");
		const downloads = JSON.parse(readFileSync(join(dist, "downloads.json"), "utf8")) as Download[];
		expect(downloads.map((download) => download.file)).toEqual(["demo-linux-x86_64.tar.gz"]);
		expect(downloads[0]?.signature).toBeUndefined();
		const archive = spawnSync("tar", ["-xzOf", join(dist, "demo-linux-x86_64.tar.gz")], {
			encoding: "utf8",
		});
		expect(archive.stdout).toBe(`the program ${PUBLIC_KEY}`);
	});

	it("puts the browser page beside the downloads, and goes without one that does not build", () => {
		const made = pack({ OPENWARE_APP_VERSION: "0.1.7" });
		expect(made.stdout).toMatch(/^browser: packaged the page, \d+ bytes$/m);
		expect(readFileSync(join(dist, "index.html"), "utf8")).toBe("page\n");
		expect(existsSync(join(dist, "downloads.json"))).toBe(true);
		const without = pack({ OPENWARE_APP_VERSION: "0.1.7", FAKE_WEB: "fails" });
		expect(without.status).toBe(0);
		expect(without.stdout).toContain("browser: the build failed");
		expect(existsSync(join(dist, "index.html"))).toBe(false);
		expect(existsSync(join(dist, "downloads.json"))).toBe(true);
	});
});
