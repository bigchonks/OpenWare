import { afterAll, describe, expect, it } from "vitest";
import { checkStructure } from "../src/check/index.ts";
import { cleanupRepos, exampleRepo, REPO, type Repo, tool } from "./helpers.ts";

const INSPECT = tool("src/features/inspect");
const CRATE = tool("crates/example-core");

afterAll(cleanupRepos);

describe("accepted code", () => {
	it("accepts the example tool with zero findings", () => {
		expect(exampleRepo().findings()).toEqual([]);
	});

	it("accepts the repository's own tools", () => {
		expect(checkStructure(REPO).findings).toEqual([]);
	});

	const HARMLESS: [string, (repo: Repo) => void][] = [
		[
			"local names, properties and strings that look like banned globals",
			(repo) =>
				repo.write(
					`${INSPECT}/logic/describe-request.ts`,
					`interface Options {
	window: number;
}

export function describeRequest(fetch: (url: string) => string, options: Options): string {
	const note = "biome-ignore and @ts-ignore are only text here";
	return \`\${fetch("x")} \${options.window} \${new Date(0).getTime()} \${Math.max(1, 2)} \${note}\`;
}
`,
				),
		],
		[
			"a type-only re-export in a feature's index.ts",
			(repo) =>
				repo.edit(
					`${INSPECT}/index.ts`,
					(text) => `${text}export type { Inspection } from "./logic/build-report.ts";\n`,
				),
		],
		[
			"Rust comments and strings that mention unsafe and allow",
			(repo) =>
				repo.edit(
					`${CRATE}/src/adler32.rs`,
					(text) =>
						`${text}\n// Never write unsafe code or #[allow(dead_code)] here.\npub const NOTE: &str = "unsafe #[allow(x)]";\npub const RAW: &str = r#"unsafe"#;\n`,
				),
		],
		[
			"lib.rs with doc comments and several re-exports",
			(repo) =>
				repo.write(
					`${CRATE}/src/lib.rs`,
					"#![forbid(unsafe_code)]\n//! Checksums.\n\nmod adler32;\n\npub use adler32::{adler32};\n",
				),
		],
	];

	it.each(HARMLESS)("accepts %s", (_name, apply) => {
		const repo = exampleRepo();
		apply(repo);
		expect(repo.findings()).toEqual([]);
	});

	it("limits findings to the requested paths", () => {
		const repo = exampleRepo();
		repo.write(tool("src/utils/helpers.ts"), "export function helper() {}\n");
		expect(checkStructure(repo.root, { paths: [INSPECT] }).findings).toEqual([]);
		expect(checkStructure(repo.root, { paths: [tool("src/utils")] }).findings).toHaveLength(1);
	});
});
