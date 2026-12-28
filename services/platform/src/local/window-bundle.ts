import { deflateRawSync } from "node:zlib";
import { CONNECTIONS, shellHeaders, toolHeaders } from "@openware/tool-build/headers";
import { type BuildFile, buildId, byPath, digestFiles } from "../build-id.ts";
import { contentType } from "../content-types.ts";
import type { DownloadSystem, ToolRelease } from "../release.ts";

/**
 * A browser app's desktop version is the desktop window (apps/window) with a bundle after it in
 * the same file: the shell and the app as the website serves them, which the program then serves
 * to its own window from the two origins below, without a connection. The Openware app
 * (apps/desktop) is packaged the same way, with the shell alone. This module writes the bundle;
 * apps/window/src/bundle.rs reads it.
 *
 * Layout: every file's bytes, then the index as JSON, then 24 bytes: the index's length and the
 * length of files and index together, each as 8 bytes with the lowest first, and BUNDLE_MAGIC.
 */
export const BUNDLE_MAGIC = "OPENWARE";
export const BUNDLE_FORMAT = 1;

/**
 * Where the program serves the shell and the app. They differ per system because the web engines
 * name a program's own addresses differently, and stay the same from one version to the next, so
 * what an app stored is still there after an update.
 */
export const WINDOW_ORIGINS: Record<DownloadSystem, { shell: string; tool: string }> = {
	linux: { shell: "openware://localhost", tool: "openwaretool://localhost" },
	windows: { shell: "https://openware.localhost", tool: "https://openwaretool.localhost" },
};

/** The app as the bundled shell reads it from its release list. */
export type BundledApp = Pick<
	ToolRelease,
	"id" | "name" | "description" | "project" | "capabilities" | "telemetry_events"
> & { version: string; build: string };

export interface BundledFile {
	origin: "shell" | "tool";
	path: string;
	type: string;
	offset: number;
	/** The bytes the bundle holds for the file. */
	stored: number;
	/** The file's own size. */
	size: number;
	/** Whether the stored bytes are the file's as a raw deflate stream. */
	deflated: boolean;
}

export interface BundleIndex {
	format: typeof BUNDLE_FORMAT;
	system: DownloadSystem;
	app: BundledApp;
	/** The response headers of each origin, as the site and tools Workers send them. */
	headers: { shell: Record<string, string>; tool: Record<string, string> };
	files: BundledFile[];
}

export interface BundleInput {
	system: DownloadSystem;
	app: Omit<BundledApp, "build">;
	shell: BuildFile[];
	/** The app's built files. The Openware app (apps/desktop) has none: it shows the site. */
	tool: BuildFile[];
}

const ENTRY = "index.html";
const OPENWARE_ID = "openware";
const PACKED = /\.(png|jpg|webp|woff2|gz|zip)$/i;

function numbers(index: number, payload: number): Uint8Array {
	const trailer = new DataView(new ArrayBuffer(16));
	trailer.setBigUint64(0, BigInt(index), true);
	trailer.setBigUint64(8, BigInt(payload), true);
	return new Uint8Array(trailer.buffer);
}

/** The bundle of one app for one system: what follows the program in the download. */
export async function windowBundle(input: BundleInput): Promise<Uint8Array<ArrayBuffer>> {
	const pages = input.app.id === OPENWARE_ID ? { shell: input.shell } : input;
	for (const name of ["shell", "tool"] as const) {
		if (name in pages && !input[name].some((file) => file.path === ENTRY))
			throw new Error(`The ${name === "tool" ? "app" : name} has no ${ENTRY}`);
	}
	const origins = WINDOW_ORIGINS[input.system];
	const parts: Uint8Array[] = [];
	const files: BundledFile[] = [];
	let offset = 0;
	const add = (origin: BundledFile["origin"], file: BuildFile) => {
		const packed = PACKED.test(file.path) ? file.data : deflateRawSync(file.data, { level: 9 });
		const deflated = packed.length < file.data.length;
		const stored = deflated ? packed : file.data;
		files.push({
			origin,
			path: file.path,
			type: contentType(file.path),
			offset,
			stored: stored.length,
			size: file.data.length,
			deflated,
		});
		parts.push(stored);
		offset += stored.length;
	};
	for (const file of [...input.shell].sort(byPath)) add("shell", file);
	for (const file of [...input.tool].sort(byPath)) add("tool", file);
	// The desktop window's origins are the program's own, not a server's, and a browser that cannot
	// match an origin in this header blocks every request.
	const { [CONNECTIONS]: _, ...tool } = toolHeaders(origins.tool, origins.shell);
	const index: BundleIndex = {
		format: BUNDLE_FORMAT,
		system: input.system,
		app: { ...input.app, build: await buildId(await digestFiles(input.tool)) },
		headers: {
			shell: shellHeaders(origins.tool, origins.shell),
			tool,
		},
		files,
	};
	const indexBytes = new TextEncoder().encode(JSON.stringify(index));
	parts.push(indexBytes, numbers(indexBytes.length, offset + indexBytes.length));
	parts.push(new TextEncoder().encode(BUNDLE_MAGIC));
	const bundle = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
	let at = 0;
	for (const part of parts) {
		bundle.set(part, at);
		at += part.length;
	}
	return bundle;
}
