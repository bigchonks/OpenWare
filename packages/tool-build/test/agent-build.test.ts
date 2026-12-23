import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { AGENT_FILE, buildAgent } from "../src/agent-build.ts";

const TYPESETTING = resolve(import.meta.dirname, "../../typesetting/src");

const HEADLESS = `
export function createSession() {
	let opened = 0;
	return {
		open: async (files) => { opened += files.length; },
		run: async (command) => { throw new Error(command + " is not a command of this build."); },
		state: () => ({ opened }),
		save: async () => ({ name: "nothing.txt", bytes: new Uint8Array() }),
		commands: () => [],
	};
}
`;

// A tool named example, as product/agents/example.json describes one, with a session of its own.
const root = mkdtempSync(join(tmpdir(), "openware-agent-build-"));
const [toolDir, outDir] = [join(root, "example"), join(root, "example/dist")];
mkdirSync(join(toolDir, "src"), { recursive: true });
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("the file a build holds for agents", () => {
	it("is not built for a tool without a headless session", async () => {
		expect(await buildAgent(toolDir, outDir, [])).toBe(false);
	});

	it("is one file that Node runs anywhere, and no part of what a browser loads", async () => {
		writeFileSync(join(toolDir, "src/headless.ts"), HEADLESS);
		expect(await buildAgent(toolDir, outDir, [])).toBe(true);
		const elsewhere = mkdtempSync(join(root, "elsewhere-"));
		const run = (args: string[], input = "") =>
			execFileSync(process.execPath, [join(outDir, AGENT_FILE), ...args], {
				cwd: elsewhere,
				input,
				encoding: "utf8",
			});
		expect(run(["version"]).trim()).toBe("0.0.0-dev");
		writeFileSync(join(elsewhere, "a.txt"), "a");
		const steps = JSON.stringify([{ open: ["a.txt"] }, { state: ["opened"] }]);
		expect(
			run(["batch"], steps)
				.trim()
				.split("\n")
				.map((line) => JSON.parse(line)),
		).toEqual([
			{ ok: true, result: null },
			{ ok: true, result: 1 },
		]);
	}, 60_000);

	it("holds the fonts and dictionaries its session loads", async () => {
		const [tool, out] = [join(root, "fonts/example"), join(root, "fonts/dist")];
		mkdirSync(join(tool, "src"), { recursive: true });
		const run = `{
			const font = await loadFont("Lato");
			const dictionary = await openDictionary("en-GB");
			return [font.length, dictionary.isCorrect("colour"), dictionary.isCorrect("color")];
		}`;
		writeFileSync(
			join(tool, "src/headless.ts"),
			`import { loadFont } from "${TYPESETTING}/index.ts";
			import { openDictionary } from "${TYPESETTING}/spelling.ts";
			${HEADLESS.replace(/run: async \(command\) => \{.*\}/, `run: async () => ${run}`)}`,
		);
		expect(await buildAgent(tool, out, [])).toBe(true);
		const file = join(mkdtempSync(join(root, "alone-")), AGENT_FILE);
		copyFileSync(join(out, AGENT_FILE), file);
		const answer = execFileSync(process.execPath, [file, "run", "example.open"], {
			encoding: "utf8",
		});
		const [size, right, wrong] = JSON.parse(answer);
		expect(size).toBeGreaterThan(50_000);
		expect([right, wrong]).toEqual([true, false]);
	}, 60_000);
});
