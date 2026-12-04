import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { collectMetrics } from "../src/metrics/index.ts";
import { cleanupRepos, exampleRepo, type Repo } from "./helpers.ts";

const CLI = join(import.meta.dirname, "../src/cli.ts");
const DEMO = "tools/demo";
const FEATURE = `${DEMO}/src/features/a`;

const KEYS = [
	"duplicated_lines",
	"largest_file_lines",
	"deepest_import_chain",
	"import_cycles",
	"shared_exports",
	"average_complexity",
	"functions",
	"baseline_entries",
];

function block(name: string): string {
	const lines = Array.from(
		{ length: 12 },
		(_, index) => `\ttotal += values[${index}] * weights[${index}] + offset;`,
	);
	return `export function ${name}(values: number[], weights: number[], offset: number): number {\n\tlet total = 0;\n${lines.join("\n")}\n\treturn total;\n}\n`;
}

/** A tool with a chain of four imports, two cycles and one duplicated block. */
function writeDemo(repo: Repo): void {
	repo.write(
		`${DEMO}/src/main.tsx`,
		'import { panel } from "./features/a/index.ts";\n\npanel(1);\n',
	);
	repo.write(`${FEATURE}/index.ts`, 'export { panel } from "./ui/a-panel.tsx";\n');
	repo.write(
		`${FEATURE}/ui/a-panel.tsx`,
		'import { step } from "../logic/step.ts";\n\nexport function panel(n: number) {\n\treturn step(n);\n}\n',
	);
	repo.write(
		`${FEATURE}/logic/step.ts`,
		'import { clamp } from "../../../shared/clamp.ts";\n\nexport function step(n: number): number {\n\treturn n > 0 ? clamp(n) : 0;\n}\n',
	);
	repo.write(
		`${DEMO}/src/shared/clamp.ts`,
		"export const LIMIT = 10;\n\nexport function clamp(n: number): number {\n\tif (n > LIMIT && n < 100) return LIMIT;\n\treturn n;\n}\n",
	);
	repo.write(
		`${FEATURE}/logic/ping.ts`,
		'import { pong } from "./pong.ts";\n\nexport function ping(): number {\n\treturn pong() + 1;\n}\n',
	);
	repo.write(
		`${FEATURE}/logic/pong.ts`,
		'import { ping } from "./ping.ts";\n\nexport function pong(): number {\n\treturn ping() - 1;\n}\n',
	);
	repo.write(`${FEATURE}/logic/again.ts`, 'import "./again.ts";\n\nexport const AGAIN = 1;\n');
	repo.write(`${FEATURE}/logic/dup-one.ts`, block("dupOne"));
	repo.write(`${FEATURE}/logic/dup-two.ts`, block("dupTwo"));
	repo.write(
		`${DEMO}/crates/demo-core/src/table.rs`,
		Array.from({ length: 40 }, (_, index) => `pub const T${index}: u32 = ${index};\n`).join(""),
	);
	repo.write(
		`${FEATURE}/logic/step.test.ts`,
		`${block("copyOne")}\n${block("copyTwo")}\n${"// filler\n".repeat(80)}`,
	);
	repo.write(
		"structure-baseline.yaml",
		`entries:\n  - { rule: complexity, file: ${FEATURE}/logic/step.ts, count: 1 }\n  - { rule: params, file: ${FEATURE}/logic/step.ts, count: 2 }\n  - { rule: params, file: tools/example/src/main.tsx, count: 1 }\n`,
	);
}

afterAll(cleanupRepos);

describe("architecture metrics", { timeout: 60_000 }, () => {
	it("measures a tool with known cycles, chains and duplicates", async () => {
		const repo = exampleRepo();
		writeDemo(repo);
		const { function_complexity: functions, ...result } = await collectMetrics(repo.root, ["demo"]);
		expect(result).toEqual({
			tools: {
				demo: {
					duplicated_lines: 15,
					largest_file_lines: 40,
					deepest_import_chain: 4,
					import_cycles: 2,
					shared_exports: 2,
					average_complexity: 1.43,
					functions: 7,
					baseline_entries: 2,
				},
			},
		});
		expect(functions.demo).toHaveLength(7);
		expect(functions.demo).toContainEqual({
			file: `${DEMO}/src/shared/clamp.ts`,
			name: "clamp",
			line: 3,
			end_line: 6,
			complexity: 2,
		});
	});

	it("lists a tool's Rust functions with their complexity, leaving out its test files", async () => {
		const repo = exampleRepo();
		writeDemo(repo);
		const rust = [
			"pub fn loudest(samples: &[f32]) -> f32 {",
			"    let mut peak = 0.0;",
			"    for sample in samples {",
			"        if sample.abs() > peak {",
			"            peak = sample.abs();",
			"        }",
			"    }",
			"    peak",
			"}",
			"",
			"pub fn silent() -> f32 {",
			"    0.0",
			"}",
			"",
		].join("\n");
		repo.write(`${DEMO}/crates/demo-core/src/level.rs`, rust);
		repo.write(`${DEMO}/crates/demo-core/src/tests.rs`, rust);
		const { function_complexity: functions } = await collectMetrics(repo.root, ["demo"]);
		const found = (functions.demo ?? []).filter((fn) => fn.file.endsWith(".rs"));
		expect(found).toEqual([
			{
				file: `${DEMO}/crates/demo-core/src/level.rs`,
				name: "loudest",
				line: 1,
				end_line: 9,
				complexity: 3,
			},
			{
				file: `${DEMO}/crates/demo-core/src/level.rs`,
				name: "silent",
				line: 11,
				end_line: 13,
				complexity: 0,
			},
		]);
	});

	it("measures the example tool without duplicates or cycles", async () => {
		const { tools } = await collectMetrics(exampleRepo().root);
		expect(Object.keys(tools)).toEqual(["example"]);
		expect(tools.example).toMatchObject({
			duplicated_lines: 0,
			import_cycles: 0,
			shared_exports: 2,
			baseline_entries: 0,
		});
	});

	it("prints exactly the documented keys as JSON, and a table as text", () => {
		const repo = exampleRepo();
		writeDemo(repo);
		const openware = (...args: string[]) =>
			spawnSync(process.execPath, [CLI, "metrics", ...args], { cwd: repo.root, encoding: "utf8" });
		const json = openware("--json");
		expect(json.status).toBe(0);
		const { tools } = JSON.parse(json.stdout) as { tools: Record<string, object> };
		expect(Object.keys(tools)).toEqual(["demo", "example"]);
		for (const metrics of Object.values(tools)) expect(Object.keys(metrics)).toEqual(KEYS);
		const text = openware("example");
		expect(text.stdout).toMatch(/^tool +duplicated_lines .*baseline_entries\nexample +0 /);
		expect(openware("missing").status).toBe(2);
	});
});
