import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { bundleSize, checkBudget } from "../src/budget.ts";

const dirs: string[] = [];

function build(files: Record<string, string | Uint8Array>): string {
	const dir = mkdtempSync(join(tmpdir(), "budget-"));
	dirs.push(dir);
	for (const [name, content] of Object.entries(files)) {
		mkdirSync(join(dir, name, ".."), { recursive: true });
		writeFileSync(join(dir, name), content);
	}
	return dir;
}

const random = (size: number): Uint8Array => crypto.getRandomValues(new Uint8Array(size));

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("bundle budget", () => {
	it("counts JavaScript, CSS, HTML and WebAssembly, and ignores other files", () => {
		const counted = build({ "assets/a.js": random(4096) });
		const withExtras = build({ "assets/a.js": random(4096), "assets/photo.png": random(50_000) });
		expect(bundleSize(withExtras)).toBeLessThan(bundleSize(counted) + 100);
		expect(
			bundleSize(build({ "x.wasm": random(2048), "i.html": "<p>", "s.css": "a{}" })),
		).toBeGreaterThan(2000);
	});

	it("passes within the budget and explains an overrun", () => {
		const dir = build({ "assets/big.js": random(20 * 1024) });
		expect(checkBudget(dir, 100)).toBeNull();
		expect(checkBudget(dir, 10)).toMatch(
			/^Bundle is \d+\.\d KB gzip, over the project budget of 10 KB$/,
		);
	});
});
