import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	COMMIT_A,
	desktopEntry,
	desktopFiles,
	digestFiles,
	files,
	idOf,
	MemoryBucket,
	toolEntry,
} from "@openware/platform/testing";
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
		const plain = await desktopEntry("desk", desktopFiles("v1"));
		const version = "0.1.47";
		const desktop = {
			...plain,
			version,
			changes: [{ version, date: new Date().toISOString(), added: ["Zoom"], fixed: ["Undo"] }],
			downloads: (plain.downloads ?? []).map((download) => ({
				...download,
				signature: "c".repeat(128),
			})),
		};
		await store.putBuild("desk", desktop.build, desktopFiles("v1"), {
			created_at: "",
			files: await digestFiles(desktopFiles("v1")),
		});
		const { release } = await publishStaging(
			store,
			COMMIT_A,
			[toolEntry("demo", build), desktop],
			new Date(),
		);
		expect(release.tools.map((tool) => tool.downloads?.length)).toEqual([undefined, 2]);
		const promoted = (await promote(store, new Date(), false)).release;
		expect(validate(release), JSON.stringify(validate.errors)).toBe(true);
		expect(validate(promoted), JSON.stringify(validate.errors)).toBe(true);
		expect(release.tools[1]).toEqual(desktop);
		expect(promoted?.tools[1]).toEqual(desktop);
		const withEntry = (extra: Record<string, unknown>) => ({
			...release,
			tools: [{ ...desktop, ...extra }],
		});
		for (const invalid of [
			{ version: "0.1" },
			{ changes: [{ version, date: "2026-11-14T00:00:00Z", added: [] }] },
			{ changes: [{ version, date: "2026-11-14T00:00:00Z", added: [""], fixed: [] }] },
			{ changes: [{ version, date: "2026-11-14T00:00:00Z", added: [], fixed: [], notes: "" }] },
			{ downloads: [{ ...plain.downloads?.[0], signature: "c".repeat(64) }] },
			{ notes: "x" },
		])
			expect(validate(withEntry(invalid)), JSON.stringify(invalid)).toBe(false);
	});
});
