import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { buildId } from "../src/build-id.ts";
import { parseEnvironments, toolForOrigin } from "../src/environments.ts";
import { promote, publishStaging } from "../src/operations.ts";
import { ReleaseStore } from "../src/store.ts";
import { COMMIT_A, files, idOf, toolEntry } from "./helpers.ts";
import { MemoryBucket } from "./memory-bucket.ts";

const SCHEMAS = resolve(import.meta.dirname, "../../../schemas");
const schema = (name: string) => JSON.parse(readFileSync(resolve(SCHEMAS, name), "utf8"));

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

describe("release manifests", () => {
	it("match schemas/release.schema.json", async () => {
		const ajv = new Ajv2020({ allErrors: true, strict: false });
		ajv.addSchema(schema("capability.schema.json"));
		const validate = ajv.compile(schema("release.schema.json"));
		const store = new ReleaseStore(new MemoryBucket());
		const build = await idOf(files("v1"));
		await store.putBuild("demo", build, files("v1"), { created_at: "", files: [] });
		const { release } = await publishStaging(
			store,
			COMMIT_A,
			[toolEntry("demo", build)],
			new Date(),
		);
		const promoted = (await promote(store, new Date(), false)).release;
		expect(validate(release), JSON.stringify(validate.errors)).toBe(true);
		expect(validate(promoted), JSON.stringify(validate.errors)).toBe(true);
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
