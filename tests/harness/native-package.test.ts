import { spawnSync } from "node:child_process";
import { generateKeyPairSync, type KeyObject, verify } from "node:crypto";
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
// the program a release build would, or fails when FAKE_CARGO is "fails", and vendoring does nothing.

const SCRIPT = join(import.meta.dirname, "../../scripts/native-package.sh");
const CARGO = `#!/bin/sh
[ "$FAKE_CARGO" = fails ] && exit 1
mkdir -p target/native/release && printf 'the program' >target/native/release/demo-app
`;

interface Download {
	readonly os: string;
	readonly file: string;
	readonly sha256: string;
	readonly signature?: string;
}

const has = (program: string, version: string) => spawnSync(program, [version]).status === 0;
// The script packages for Linux on a Linux x86_64 machine only, and signs with OpenSSL.
const runs =
	process.platform === "linux" &&
	process.arch === "x64" &&
	has("bash", "--version") &&
	has("openssl", "version");

// Made when Openware runs, so a machine that skips it is left nothing.
let root: string;
let dist: string;
let key: string;
let publicKey: KeyObject;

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
		key = join(root, "update-key.pem");
		const pair = generateKeyPairSync("ed25519");
		publicKey = pair.publicKey;
		for (const folder of ["scripts", "bin", "tools/demo"]) {
			mkdirSync(join(root, folder), { recursive: true });
		}
		copyFileSync(SCRIPT, join(root, "scripts/native-package.sh"));
		writeFileSync(join(root, "scripts/native-vendor.sh"), "");
		executable(join(root, "bin/cargo"), CARGO);
		executable(join(root, "bin/rustup"), "#!/bin/sh\n");
		writeFileSync(join(root, "tools/demo/Cargo.toml"), '[package]\nname = "demo-app"\n');
		// As a manifest saved on Windows, with the id quoted: the registry reads the same id from it.
		writeFileSync(join(root, "tools/demo/tool.yaml"), 'id: "demo" # the id\r\nname: Demo\r\n');
		writeFileSync(key, pair.privateKey.export({ format: "pem", type: "pkcs8" }));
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
		leaveDist();
		expect(pack({ OPENWARE_APP_VERSION: "newest" }).status).toBe(2);
		expect(existsSync(dist)).toBe(false);
	});

	it("signs each download for the tool its folder names", () => {
		leaveDist();
		const run = pack({ OPENWARE_APP_VERSION: "0.1.7", OPENWARE_UPDATE_KEY: key });
		expect(run.stderr).toBe("");
		expect(run.status).toBe(0);
		expect(existsSync(join(dist, "left-over.txt"))).toBe(false);
		expect(readFileSync(join(dist, "version.txt"), "utf8")).toBe("0.1.7\n");
		const downloads = JSON.parse(readFileSync(join(dist, "downloads.json"), "utf8")) as Download[];
		expect(downloads.map((download) => download.file)).toEqual(["demo-linux-x86_64.tar.gz"]);
		const [download] = downloads;
		const message = `openware-update-v1\ndemo\n0.1.7\nlinux\nx86_64\n${download?.sha256}\n`;
		const signature = Buffer.from(download?.signature ?? "", "hex");
		expect(verify(null, Buffer.from(message), publicKey, signature)).toBe(true);
	});
});
