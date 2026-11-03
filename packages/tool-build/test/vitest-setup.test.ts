import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import "../src/vitest-setup.ts";

describe("vitest setup", () => {
	it("serves file: URLs from disk", async () => {
		const url = pathToFileURL(import.meta.filename).href;
		const response = await fetch(url);
		expect(await response.text()).toBe(readFileSync(import.meta.filename, "utf8"));
	});

	it("serves the jsdom origin from the working directory and labels WebAssembly", async () => {
		const dir = mkdtempSync(join(process.cwd(), ".tmp-"));
		try {
			writeFileSync(join(dir, "m.wasm"), new Uint8Array([0, 97, 115, 109]));
			const response = await fetch(`http://localhost:3000/${basename(dir)}/m.wasm`);
			expect(response.headers.get("Content-Type")).toBe("application/wasm");
			expect(new Uint8Array(await response.arrayBuffer())).toEqual(
				new Uint8Array([0, 97, 115, 109]),
			);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
