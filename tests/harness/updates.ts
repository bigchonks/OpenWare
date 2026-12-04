import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { onTestFinished } from "vitest";

// Update sites for a native tool's validation tests: local servers that answer as the platform's
// shell does (docs/platform.md, Desktop tools), with downloads signed by a key made for the test.
// The openware-native crate reads them through its test settings file, which debug builds honour.

export interface ReleasedChange {
	readonly version: string;
	readonly added?: readonly string[];
	readonly fixed?: readonly string[];
}

/** What one channel's site says is current. */
export interface Released {
	readonly version: string;
	readonly changes?: readonly ReleasedChange[];
	/** The new binary's bytes; some of its own when left out. */
	readonly binary?: Uint8Array;
	/** A fault to release with: a signature of another version, or a file other than the one signed. */
	readonly fault?: "signature" | "file";
}

export interface UpdateSites {
	/** For the session: names the test settings file. */
	readonly env: Readonly<Record<string, string>>;
	/** Where an installed update is written, in place of the running binary. */
	readonly target: string;
	/** The binary each channel released. */
	readonly binary: (channel: "stable" | "preview") => Uint8Array;
}

const ARCH = "x86_64";
const DATE = "2026-11-14T12:00:00+00:00";
/** A site address nothing answers on. */
const UNREACHABLE = "http://127.0.0.1:9";

/** A .tar.gz holding one executable file, as scripts/native-package.sh makes for Linux. */
function archive(name: string, bytes: Uint8Array): Uint8Array {
	const header = Buffer.alloc(512);
	const field = (text: string, offset: number) => header.write(text, offset, "ascii");
	field(name, 0);
	field("0000755\0", 100);
	field("0000000\0", 108);
	field("0000000\0", 116);
	field(`${bytes.length.toString(8).padStart(11, "0")}\0`, 124);
	field("00000000000\0", 136);
	field("        ", 148);
	field("0", 156);
	field("ustar\0", 257);
	field("00", 263);
	const sum = header.reduce((total, byte) => total + byte, 0);
	field(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
	const padding = Buffer.alloc((512 - (bytes.length % 512)) % 512);
	return gzipSync(Buffer.concat([header, bytes, padding, Buffer.alloc(1024)]));
}

function serve(files: ReadonlyMap<string, Uint8Array>): Promise<Server> {
	const server = createServer((request, response) => {
		const body = files.get(request.url ?? "");
		response.writeHead(body ? 200 : 404, { "Content-Length": body?.length ?? 0 });
		response.end(body);
	});
	return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

/**
 * Starts a site for each channel given and returns the environment for a session of `tool` at
 * version `installed` that reads them. A channel left out has no site, and "unreachable" gives it
 * one that nothing answers. Everything is closed and deleted when the test finishes.
 */
export async function updateSites(
	tool: string,
	installed: string,
	released: { readonly stable?: Released | "unreachable"; readonly preview?: Released },
): Promise<UpdateSites> {
	const folder = mkdtempSync(join(tmpdir(), "openware-updates-"));
	const { publicKey, privateKey } = generateKeyPairSync("ed25519");
	const settings: Record<string, string> = {
		version: installed,
		public_key: publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("hex"),
		target: join(folder, "installed"),
	};
	const binaries = new Map<string, Uint8Array>();
	const servers: Server[] = [];
	for (const channel of ["stable", "preview"] as const) {
		const release = released[channel];
		if (release === undefined) continue;
		if (release === "unreachable") {
			settings[channel] = UNREACHABLE;
			continue;
		}
		const binary = release.binary ?? Buffer.from(`${tool} ${release.version} for ${channel}`);
		binaries.set(channel, binary);
		const files = new Map<string, Uint8Array>();
		const server = await serve(files);
		servers.push(server);
		const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		settings[channel] = origin;
		const packages = { windows: binary, linux: archive(tool, binary) };
		const downloads = Object.entries(packages).map(([os, bytes]) => {
			const file = os === "windows" ? `${tool}.exe` : `${tool}.tar.gz`;
			const sha256 = createHash("sha256").update(bytes).digest("hex");
			const signed = release.fault === "signature" ? "0.0.0" : release.version;
			const message = `openware-update-v1\n${tool}\n${signed}\n${os}\n${ARCH}\n${sha256}\n`;
			const signature = sign(null, Buffer.from(message), privateKey).toString("hex");
			files.set(`/files/${file}`, release.fault === "file" ? Buffer.from("another file") : bytes);
			return {
				os,
				arch: ARCH,
				url: `${origin}/files/${file}`,
				size: bytes.length,
				sha256,
				signature,
			};
		});
		const changes = (release.changes ?? []).map((change) => ({
			version: change.version,
			date: DATE,
			added: change.added ?? [],
			fixed: change.fixed ?? [],
		}));
		const feed = {
			id: tool,
			name: tool,
			version: release.version,
			page: `${origin}/apps/${tool}`,
			changes,
			downloads,
		};
		files.set(`/releases/apps/${tool}.json`, Buffer.from(JSON.stringify(feed)));
	}
	const file = join(folder, "settings.json");
	writeFileSync(file, JSON.stringify(settings));
	onTestFinished(() => {
		for (const server of servers) server.close();
		rmSync(folder, { recursive: true, force: true });
	});
	return {
		env: { OPENWARE_UPDATE_TEST: file },
		target: settings.target ?? "",
		binary: (channel) => binaries.get(channel) ?? new Uint8Array(),
	};
}
