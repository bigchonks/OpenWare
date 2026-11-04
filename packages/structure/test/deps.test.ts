import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { loadStructure } from "../src/config.ts";
import { buildDepcruiseConfig, GENERATED_CONFIG } from "../src/deps/depcruise-config.ts";
import { runDepcruise } from "../src/deps/run-depcruise.ts";
import { readProjects } from "../src/repo.ts";
import { cleanupRepos, exampleRepo, REPO, tool } from "./helpers.ts";

const INSPECT = tool("src/features/inspect");
const ACCOUNT = tool("src/features/account");

afterAll(cleanupRepos);

describe("generated dependency-cruiser rules", () => {
	const config = buildDepcruiseConfig(loadStructure(REPO), readProjects(REPO));
	const names = config.forbidden.map((rule) => rule.name);

	it("has one rule per role, split by project where allowed_packages applies", () => {
		expect(names).toEqual(
			expect.arrayContaining([
				"entry-imports",
				"feature-api-imports",
				"bench-flow-imports",
				"logic-imports-example",
				"logic-imports-pdf-toolkit",
				"cross-feature-imports",
				"import-escapes-tool",
			]),
		);
	});

	it("writes valid regular expressions that respect role order", () => {
		for (const rule of config.forbidden) {
			for (const pattern of [
				rule.from.path,
				...(rule.from.pathNot ?? []),
				...(rule.to.pathNot ?? []),
			]) {
				expect(() => new RegExp(pattern)).not.toThrow();
			}
		}
		const logic = config.forbidden.find((rule) => rule.name === "logic-imports-example");
		const test = "tools/example/src/features/inspect/logic/checksum.test.ts";
		expect(logic?.from.pathNot?.some((pattern) => new RegExp(pattern).test(test))).toBe(true);
	});
});

describe("running dependency-cruiser", { timeout: 60_000 }, () => {
	it("accepts the example tool and writes the generated config", async () => {
		const repo = exampleRepo();
		const result = await runDepcruise(repo.root);
		expect(result.findings).toEqual([]);
		expect(result.modulesCruised).toBeGreaterThan(10);
		expect(existsSync(join(repo.root, GENERATED_CONFIG))).toBe(true);
	});

	it("rejects cross-feature imports and disallowed packages", async () => {
		const repo = exampleRepo();
		repo.edit(
			`${ACCOUNT}/ui/account-panel.tsx`,
			(text) => `import { buildReport } from "../../inspect/logic/build-report.ts";\n${text}`,
		);
		repo.edit(
			`${INSPECT}/logic/checksum.ts`,
			(text) => `import { createSignal } from "solid-js";\n${text}`,
		);
		repo.edit(
			`${INSPECT}/ui/inspect-panel.tsx`,
			(text) => `import { chunk } from "lodash";\n${text}`,
		);
		const rules = (await runDepcruise(repo.root)).findings.map(
			(item) => `${item.rule} ${item.file}`,
		);
		expect(rules).toEqual(
			expect.arrayContaining([
				`deps:cross-feature-imports ${ACCOUNT}/ui/account-panel.tsx`,
				`deps:logic-imports-example ${INSPECT}/logic/checksum.ts`,
				`deps:component-imports-example ${INSPECT}/ui/inspect-panel.tsx`,
			]),
		);
	});
});
