import { afterAll, describe, expect, it } from "vitest";
import { checkStructure } from "../src/check/index.ts";
import { cleanupRepos, exampleRepo, REPO, type Repo, tool } from "./helpers.ts";

const INSPECT = tool("src/features/inspect");
const ACCOUNT = tool("src/features/account");
const CRATE = tool("crates/example-core");

const SUM_SIZES = `export function sumSizes(files: { size: number; name: string }[]): number {
	let total = 0;
	for (const file of files) {
		if (file.name.endsWith(".tmp")) continue;
		total += file.size;
	}
	return Math.max(total, 0);
}
`;

function smallTwins(repo: Repo): void {
	const isEmpty = (name: string) =>
		`export function ${name}(items: unknown[]): boolean {\n\treturn items.length === 0;\n}\n`;
	const note = (name: string) =>
		`export function ${name}() {\n\treturn <p class="note">Nothing here yet.</p>;\n}\n`;
	repo.write(`${INSPECT}/logic/is-empty.ts`, isEmpty("isEmpty"));
	repo.write(`${ACCOUNT}/logic/has-none.ts`, isEmpty("hasNone"));
	repo.write(`${INSPECT}/ui/empty-note.tsx`, note("EmptyNote"));
	repo.write(`${ACCOUNT}/ui/blank-note.tsx`, note("BlankNote"));
}

afterAll(cleanupRepos);

describe("accepted code", () => {
	it("accepts the example tool with zero findings", () => {
		expect(exampleRepo().findings()).toEqual([]);
	});

	it("holds the example tool's stylesheets to the style rules", () => {
		const repo = exampleRepo();
		const uses = repo.read(tool("src/main.css")).split("var(--suite-").length - 1;
		repo.edit(tool("src/main.css"), (text) => text.replaceAll("var(--suite-", "var(--suite-x-"));
		const unknown = repo.findings().filter((item) => item.rule === "style-unknown-token");
		expect(uses).toBeGreaterThan(0);
		expect(unknown).toHaveLength(uses);
	});

	it("accepts a frame with tool-wide state and a component two parts share", () => {
		const repo = exampleRepo();
		repo.write(
			tool("src/model/document.ts"),
			'import { createSignal } from "solid-js";\n\nexport const [fileName, setFileName] = createSignal("");\n',
		);
		repo.write(
			tool("src/shared/ui/file-badge.tsx"),
			'import { fileName } from "../../model/document.ts";\n\nexport function FileBadge() {\n\treturn <span class="file-badge">{fileName()}</span>;\n}\n',
		);
		repo.write(tool("src/shared/ui/file-badge.css"), ".file-badge {\n\tfont-weight: 600;\n}\n");
		repo.write(
			tool("src/app/frame.tsx"),
			`import type { Suite } from "@suite/tool-sdk";
import { AccountPanel } from "../features/account/index.ts";
import { InspectPanel } from "../features/inspect/index.ts";
import { FileBadge } from "../shared/ui/file-badge.tsx";
import "./frame.css";

export function Frame(props: { suite: Suite }) {
	return (
		<div class="frame">
			<FileBadge />
			<InspectPanel suite={props.suite} />
			<AccountPanel suite={props.suite} />
		</div>
	);
}
`,
		);
		repo.write(tool("src/app/frame.css"), ".frame {\n\tdisplay: grid;\n}\n");
		repo.edit(`${INSPECT}/ui/inspect-panel.tsx`, (text) =>
			text.replace(
				/^/,
				'import { setFileName } from "../../../model/document.ts";\nimport { FileBadge } from "../../../shared/ui/file-badge.tsx";\n',
			),
		);
		expect(repo.findings()).toEqual([]);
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
		["small functions and component shells that look alike", smallTwins],
		[
			"a test that repeats the function it tests",
			(repo) => {
				repo.write(`${ACCOUNT}/logic/sum-sizes.ts`, SUM_SIZES);
				repo.write(
					`${ACCOUNT}/logic/sum-sizes.test.ts`,
					`import { expect, it } from "vitest";\nimport { sumSizes } from "./sum-sizes.ts";\n\n${SUM_SIZES.replace("export function sumSizes", "function expectedSum")}\nit("sums", () => {\n\texpect(sumSizes([])).toBe(expectedSum([]));\n});\n`,
				);
			},
		],
		[
			"functions of the same size with a different shape",
			(repo) => {
				repo.write(`${ACCOUNT}/logic/sum-sizes.ts`, SUM_SIZES);
				repo.write(
					`${INSPECT}/logic/longest-name.ts`,
					`export function longestName(files: { size: number; name: string }[]): string {
	let best = "";
	files.forEach((file) => {
		best = file.name.length > best.length && file.size > 0 ? file.name : best;
	});
	return best.trim().toLowerCase();
}
`,
				);
			},
		],
		[
			"owner benchmark files in bench/",
			(repo) => {
				repo.write(tool("bench/inspect.yaml"), "name: inspect\n");
				repo.write(
					tool("bench/inspect.spec.ts"),
					'import { expect, test } from "@suite/e2e";\n\ntest("opens", async ({ openTool }) => {\n\tconst page = await openTool("example");\n\tawait expect(page.getByRole("heading", { name: "Example" })).toBeVisible();\n});\n',
				);
				repo.write(
					tool("bench/checksum_bench.rs"),
					"pub fn checksum_bench(data: &[u8]) -> u32 {\n    data.iter().map(|byte| u32::from(*byte)).sum()\n}\n",
				);
			},
		],
	];

	it.each(HARMLESS)("accepts %s", (_name, apply) => {
		const repo = exampleRepo();
		apply(repo);
		expect(repo.findings()).toEqual([]);
	});

	it("never compares functions across tools", () => {
		const repo = exampleRepo();
		repo.write(`${ACCOUNT}/logic/sum-sizes.ts`, SUM_SIZES);
		repo.write("tools/other/src/shared/sum-sizes.ts", SUM_SIZES);
		const rules = repo.findings().map((item) => item.rule);
		expect(rules).not.toContain("reimplementation");
	});

	it("limits findings to the requested paths", () => {
		const repo = exampleRepo();
		repo.write(tool("src/utils/helpers.ts"), "export function helper() {}\n");
		expect(checkStructure(repo.root, { paths: [INSPECT] }).findings).toEqual([]);
		expect(checkStructure(repo.root, { paths: [tool("src/utils")] }).findings).toHaveLength(1);
	});
});
