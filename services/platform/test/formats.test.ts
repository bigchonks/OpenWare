import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildId } from "../src/build-id.ts";
import { parseEnvironments, toolForOrigin } from "../src/environments.ts";

describe("build ids", () => {
	// The same vector is checked by subnet/releaser/tests/test_build_id.py.
	it("match the shared test vector", async () => {
		const digests = [
			{ path: "index.html", sha256: "a".repeat(64), size: 1 },
			{ path: "assets/app.js", sha256: "b".repeat(64), size: 1 },
		];
		expect(await buildId(digests)).toBe("e38c323ba2dc223b98864aac117bf9ec");
	});
});

describe("environments", () => {
	it("parse the wrangler settings and map tool origins", () => {
		const wrangler = readFileSync(resolve(import.meta.dirname, "../wrangler.tools.jsonc"), "utf8");
		const settings = JSON.parse(wrangler.replace(/^\s*\/\/.*$/gm, "")).vars.ENVIRONMENTS;
		const configs = parseEnvironments(settings);
		expect(configs.map((config) => config.name)).toEqual(["production", "staging"]);
		const found = toolForOrigin(
			configs,
			new URL("http://pdf-toolkit.staging-tools.localhost:4174/x"),
		);
		expect(found?.config.name).toBe("staging");
		expect(found?.tool).toBe("pdf-toolkit");
		expect(() =>
			parseEnvironments([{ name: "dev", shell_origin: "x", tools_origin: "y" }]),
		).toThrow();
	});
});
