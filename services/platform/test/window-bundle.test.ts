import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildId, digestFiles } from "../src/build-id.ts";
import {
	BUNDLE_MAGIC,
	type BundleIndex,
	type BundleInput,
	WINDOW_ORIGINS,
	windowBundle,
} from "../src/local/window-bundle.ts";

const text = (value: string) => new TextEncoder().encode(value);
const script = "export const answer = 42;\n".repeat(40);

const input = (system: BundleInput["system"]): BundleInput => ({
	system,
	app: {
		id: "demo",
		name: "Tool demo",
		description: "A test tool",
		project: "demo",
		capabilities: ["files.save", "ui.theme"],
		telemetry_events: ["opened"],
		version: "0.1.47",
	},
	shell: [
		{ path: "index.html", data: text('<div id="root"></div>') },
		{ path: "assets/shell.js", data: text(script) },
	],
	tool: [
		{ path: "index.html", data: text("<main></main>") },
		{ path: "assets/tool.js", data: text(script) },
		{ path: "icon.png", data: new Uint8Array([137, 80, 78, 71]) },
	],
});

function read(bundle: Uint8Array<ArrayBuffer>): { index: BundleIndex; files: Uint8Array } {
	const end = bundle.length;
	expect(new TextDecoder().decode(bundle.subarray(end - 8))).toBe(BUNDLE_MAGIC);
	const numbers = new DataView(bundle.buffer, end - 24, 16);
	const indexLength = Number(numbers.getBigUint64(0, true));
	const payload = Number(numbers.getBigUint64(8, true));
	expect(payload).toBe(end - 24);
	const indexStart = end - 24 - indexLength;
	const index = JSON.parse(new TextDecoder().decode(bundle.subarray(indexStart, end - 24)));
	return { index, files: bundle.subarray(0, indexStart) };
}

describe("the bundle of a browser tool's desktop version", () => {
	it("holds the shell alone for the Openware app, and an app's page for every other", async () => {
		const openware = { ...input("linux"), tool: [] };
		const app = { ...openware.app, id: "openware" };
		const bundle = await windowBundle({ ...openware, app });
		expect(new TextDecoder().decode(bundle.slice(-8))).toBe(BUNDLE_MAGIC);
		await expect(windowBundle(openware)).rejects.toThrow("The app has no index.html");
	});

	it("holds the shell and the app, each file once, with the app named by its files", async () => {
		const given = input("linux");
		const { index, files } = read(await windowBundle(given));
		expect(index.format).toBe(1);
		expect(index.system).toBe("linux");
		expect(index.app).toEqual({
			...given.app,
			build: await buildId(await digestFiles(given.tool)),
		});
		expect(index.files.map((file) => `${file.origin}:${file.path}`)).toEqual([
			"shell:assets/shell.js",
			"shell:index.html",
			"tool:assets/tool.js",
			"tool:icon.png",
			"tool:index.html",
		]);
		let offset = 0;
		for (const file of index.files) {
			expect(file.offset).toBe(offset);
			offset += file.stored;
			const stored = files.subarray(file.offset, file.offset + file.stored);
			const data = file.deflated ? inflateRawSync(stored) : stored;
			const given_ = (file.origin === "shell" ? given.shell : given.tool).find(
				(entry) => entry.path === file.path,
			);
			expect(new Uint8Array(data)).toEqual(given_?.data);
			expect(file.size).toBe(given_?.data.length);
		}
		expect(offset).toBe(files.length);
		const byPath = Object.fromEntries(index.files.map((file) => [file.path, file]));
		expect(byPath["assets/tool.js"]).toMatchObject({
			type: "text/javascript; charset=utf-8",
			deflated: true,
		});
		expect(byPath["assets/tool.js"]?.stored).toBeLessThan(script.length);
		expect(byPath["icon.png"]).toMatchObject({ type: "image/png", deflated: false, stored: 4 });
	});

	it("carries the website's headers for the origins of its system", async () => {
		for (const system of ["linux", "windows"] as const) {
			const { index } = read(await windowBundle(input(system)));
			const { shell, tool } = WINDOW_ORIGINS[system];
			const policy = index.headers.shell["Content-Security-Policy"];
			expect(policy).toContain(`frame-src ${tool}`);
			expect(policy).toContain("connect-src 'self'");
			expect(index.headers.shell["Cross-Origin-Opener-Policy"]).toBe("same-origin");
			expect(index.headers.tool["Content-Security-Policy"]).toContain(`frame-ancestors ${shell}`);
			expect(index.headers.tool["Content-Security-Policy"]).toContain(
				`script-src 'self' ${tool} 'wasm-unsafe-eval'`,
			);
			expect(index.headers.tool["Access-Control-Allow-Origin"]).toBe("*");
			expect(index.headers.tool["Connection-Allowlist"]).toBeUndefined();
		}
		expect(WINDOW_ORIGINS.linux.shell).not.toBe(WINDOW_ORIGINS.linux.tool);
		expect(WINDOW_ORIGINS.windows.shell).not.toBe(WINDOW_ORIGINS.windows.tool);
	});

	it("is the same for the same files, whatever their order", async () => {
		const given = input("windows");
		const turned = { ...given, shell: [...given.shell].reverse(), tool: [...given.tool].reverse() };
		expect(await windowBundle(turned)).toEqual(await windowBundle(given));
	});

	it("needs the page of the shell and of the app", async () => {
		const given = input("linux");
		await expect(windowBundle({ ...given, shell: given.shell.slice(1) })).rejects.toThrow(
			"The shell has no index.html",
		);
		await expect(windowBundle({ ...given, tool: given.tool.slice(1) })).rejects.toThrow(
			"The app has no index.html",
		);
	});
});
