import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { MUTANT, REACH } from "./backend.ts";
import { browser } from "./browser.ts";

const tree = mkdtempSync(join(tmpdir(), "openware-mutation-"));
afterAll(() => rmSync(tree, { recursive: true, force: true }));

const SOURCES = {
	"headless.ts":
		'import { larger } from "./features/size/logic/larger.ts";\nimport { t } from "./text.ts";\nconsole.log(larger(2, 1), t());\n',
	"features/size/logic/larger.ts":
		"export const larger = (a: number, b: number): boolean => a > b;\nexport const unused = (a: number): number => -a;\n",
	"text.ts": 'export const t = (): string => (1 > 2 ? "one" : "two");\n',
	"app/frame.tsx": "export const size = 1 + 2;\n",
};

it("puts the bugs of the code behind the headless session into one copy that Node runs", async () => {
	const place = { tree, state: tree, tool: "tools/sizes" };
	const src = join(tree, "tools/sizes/src");
	for (const [name, text] of Object.entries(SOURCES)) {
		mkdirSync(dirname(join(src, name)), { recursive: true });
		writeFileSync(join(src, name), text);
	}
	const mutants = await browser.instrument(place);
	const file = "tools/sizes/src/features/size/logic/larger.ts";
	expect(mutants.map(({ id, file, line, text }) => [id, file, line, text])).toEqual([
		[1, file, 1, "undefined"],
		[2, file, 1, "a >= b"],
		[3, file, 1, "a <= b"],
		[4, file, 2, "undefined"],
		[5, file, 2, "a"],
	]);
	const run = (env: Record<string, string>) =>
		execFileSync(process.execPath, [join(src, "headless.ts")], { env, encoding: "utf8" }).trim();
	const reach = join(tree, "reach.txt");
	expect(run({ [REACH]: reach })).toBe("true two");
	expect(readFileSync(reach, "utf8")).toBe("1\n2\n3\n");
	expect(run({ [MUTANT]: "3" })).toBe("false two");
}, 30_000);
