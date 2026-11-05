import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { COMMIT_A, files, idOf, MemoryBucket, toolEntry } from "@suite/platform/testing";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { promote, publishStaging } from "../src/operations.ts";
import { ReleaseStore } from "../src/store.ts";

const SCHEMAS = resolve(import.meta.dirname, "../../../schemas");
const schema = (name: string) => JSON.parse(readFileSync(resolve(SCHEMAS, name), "utf8"));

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
