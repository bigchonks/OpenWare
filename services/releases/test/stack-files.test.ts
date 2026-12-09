import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renewBundleFolders, writeTokenFile } from "../src/local/stack-files.ts";

let directory: string;

beforeEach(() => {
	directory = mkdtempSync(join(tmpdir(), "openware-stack-files-"));
});

afterEach(() => {
	rmSync(directory, { recursive: true, force: true });
});

const permissions = (file: string) => statSync(file).mode & 0o777;

describe("the release service's token file", () => {
	it("holds the token as ADMIN_TOKEN, in a state directory that may not exist yet", () => {
		const state = join(directory, "state");
		const file = writeTokenFile(state, "Abc123._~+/=-");
		expect(file).toBe(join(state, "release-service.env"));
		expect(readFileSync(file, "utf8")).toBe("ADMIN_TOKEN=Abc123._~+/=-\n");
	});

	it.skipIf(process.platform === "win32")("can be read by its user only", () => {
		expect(permissions(writeTokenFile(directory, "local-admin"))).toBe(0o600);
	});

	it("replaces the file an earlier stack left, whatever its permissions", () => {
		const stale = join(directory, "release-service.env");
		writeFileSync(stale, "ADMIN_TOKEN=earlier\n");
		chmodSync(stale, 0o644);
		const file = writeTokenFile(directory, "local-admin");
		expect(file).toBe(stale);
		expect(readFileSync(file, "utf8")).toBe("ADMIN_TOKEN=local-admin\n");
		if (process.platform !== "win32") expect(permissions(file)).toBe(0o600);
	});

	it.each(["a b", "a#b", "a$b", '"x"', "a\nb", "a\\b", "a'b"])(
		"refuses the token %j, which an env file would read as something else",
		(token) => {
			expect(() => writeTokenFile(directory, token)).toThrow("may only hold");
			expect(() => statSync(join(directory, "release-service.env"))).toThrow();
		},
	);

	it("puts a signing key on one line", () => {
		const pem =
			"-----BEGIN PRIVATE KEY-----\nMC4CAQAwBQYDK2VwBCIEIA==\n-----END PRIVATE KEY-----\n";
		const file = writeTokenFile(directory, "local-admin", pem);
		expect(readFileSync(file, "utf8")).toBe(
			"ADMIN_TOKEN=local-admin\n" +
				"UPDATE_SIGNING_KEY=-----BEGIN PRIVATE KEY-----MC4CAQAwBQYDK2VwBCIEIA==-----END PRIVATE KEY-----\n",
		);
		expect(() => writeTokenFile(directory, "local-admin", "a=b c#")).toThrow("PEM private key");
	});

	it("refuses an empty token, and says so", () => {
		expect(() => writeTokenFile(directory, "")).toThrow("The release token is empty");
	});
});

describe("the Workers' temporary bundle folders", () => {
	const now = new Date("2026-11-16T12:00:00Z");
	const twoDaysBack = new Date(now.getTime() - 2 * 86_400_000);

	function bundleFolder(packageName: string, name: string): string {
		const folder = join(directory, packageName, ".wrangler/tmp", name);
		mkdirSync(folder, { recursive: true });
		utimesSync(folder, twoDaysBack, twoDaysBack);
		return folder;
	}

	it("get a current age in every package", () => {
		const folders = [
			bundleFolder("releases", "dev-a1"),
			bundleFolder("releases", "bundle-b2"),
			bundleFolder("platform", "dev-c3"),
		];
		renewBundleFolders([join(directory, "releases"), join(directory, "platform")], now);
		for (const folder of folders) expect(statSync(folder).mtime).toEqual(now);
	});

	it("are not looked for in a package that has never run a Worker", () => {
		const folder = bundleFolder("releases", "dev-a1");
		mkdirSync(join(directory, "accounts"));
		const packages = ["accounts", "missing", "releases"].map((name) => join(directory, name));
		expect(() => renewBundleFolders(packages, now)).not.toThrow();
		expect(statSync(folder).mtime).toEqual(now);
	});
});
