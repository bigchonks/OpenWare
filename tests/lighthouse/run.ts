// Audits the shell with Lighthouse against a running local stack: the landing page, the catalog and
// the workspace of every app in the current release, with the mobile and desktop presets. Each page
// is audited several times and the run with the median performance score counts, as Lighthouse
// advises, because scores vary with the load on the machine.
// Usage: pnpm lighthouse [--base http://app.localhost:4173] [--runs 3]
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { launch } from "chrome-launcher";
import lighthouse, { type Config, desktopConfig, type RunnerResult } from "lighthouse";

const MINIMUM = 90;
// Lighthouse warns below this CPU benchmark index that its default mobile CPU slowdown is too strong.
const SLOW_CPU = 1000;
const GATED = ["performance", "accessibility"];
const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"];
const PRESETS: Preset[] = [{ name: "mobile" }, { name: "desktop", config: desktopConfig }];
const REPORTS = resolve(import.meta.dirname, "../../lighthouse-report");

interface Preset {
	name: string;
	config?: Config;
}

interface Audit {
	path: string;
	preset: string;
	scores: Map<string, number | null>;
	benchmark: number;
}

async function pagesToAudit(base: string): Promise<string[]> {
	const response = await fetch(`${base}/releases/current.json`).catch(() => undefined);
	if (!response?.ok) throw new Error(`No release at ${base}. Start the local stack first.`);
	const manifest = (await response.json()) as { release: { tools: { id: string }[] } | null };
	return ["/", "/apps", ...(manifest.release?.tools ?? []).map((tool) => `/t/${tool.id}`)];
}

const performance = (result: RunnerResult) => result.lhr.categories.performance?.score ?? 0;

/** Runs Lighthouse `runs` times on one page and keeps the run with the median performance score. */
async function medianRun(url: string, port: number, preset: Preset, runs: number) {
	const results: RunnerResult[] = [];
	for (let run = 0; run < runs; run += 1) {
		const flags = { port, output: "html" as const, logLevel: "error" as const };
		const result = await lighthouse(url, flags, preset.config);
		if (result !== undefined) results.push(result);
	}
	results.sort((a, b) => performance(a) - performance(b));
	return results[Math.floor(results.length / 2)];
}

async function audit(
	base: string,
	path: string,
	port: number,
	run: { preset: Preset; runs: number },
) {
	const result = await medianRun(`${base}${path}`, port, run.preset, run.runs);
	const problem = result === undefined ? "no result" : result.lhr.runtimeError?.message;
	if (problem !== undefined) console.error(`${path} (${run.preset.name}): ${problem}`);
	if (result !== undefined) {
		const name = path === "/" ? "landing" : path.slice(1).replaceAll("/", "-");
		writeFileSync(resolve(REPORTS, `${run.preset.name}-${name}.html`), String(result.report));
	}
	const score = (id: string) => result?.lhr.categories[id]?.score ?? null;
	return {
		path,
		preset: run.preset.name,
		scores: new Map(CATEGORIES.map((id) => [id, score(id)])),
		benchmark: result?.lhr.environment.benchmarkIndex ?? 0,
	};
}

const passes = (score: number | null) => score !== null && Math.round(score * 100) >= MINIMUM;
const failed = (audit: Audit) => GATED.some((id) => !passes(audit.scores.get(id) ?? null));

function printTable(audits: Audit[]): void {
	const cell = (score: number | null) =>
		score === null ? "error" : String(Math.round(score * 100));
	const rows = [
		["Page", "Preset", ...CATEGORIES, ""],
		...audits.map((audit) => [
			audit.path,
			audit.preset,
			...CATEGORIES.map((id) => cell(audit.scores.get(id) ?? null)),
			failed(audit) ? "below 90" : "",
		]),
	];
	const widths =
		rows[0]?.map((_, column) => Math.max(...rows.map((row) => row[column]?.length ?? 0))) ?? [];
	for (const row of rows) {
		console.log(
			row
				.map((text, column) => text.padEnd(widths[column] ?? 0))
				.join("  ")
				.trimEnd(),
		);
	}
}

async function main(): Promise<void> {
	const { values } = parseArgs({
		options: {
			base: { type: "string", default: "http://app.localhost:4173" },
			runs: { type: "string", default: "3" },
		},
	});
	const base = values.base.replace(/\/$/, "");
	const runs = Math.max(1, Number.parseInt(values.runs, 10) || 1);
	const paths = await pagesToAudit(base);
	mkdirSync(REPORTS, { recursive: true });
	// Playwright's Chromium, so no other browser is needed. Playwright also runs it without the sandbox.
	const chrome = await launch({
		chromePath: chromium.executablePath(),
		chromeFlags: ["--headless=new", "--no-sandbox"],
	});
	const audits: Audit[] = [];
	try {
		for (const preset of PRESETS) {
			for (const path of paths) audits.push(await audit(base, path, chrome.port, { preset, runs }));
		}
	} finally {
		chrome.kill();
	}
	printTable(audits);
	console.log(`\nMedian performance of ${runs} run(s) per page. Reports: ${REPORTS}`);
	const slowest = Math.min(...audits.map((audit) => audit.benchmark));
	if (slowest < SLOW_CPU) {
		console.log(
			`This machine's CPU benchmark index fell to ${Math.round(slowest)}. Below ${SLOW_CPU}, Lighthouse warns that mobile performance scores come out lower than on the machines it is tuned for.`,
		);
	}
	if (audits.some(failed)) {
		console.error(`Performance and accessibility must be ${MINIMUM} or more on every page.`);
		process.exitCode = 1;
	}
}

await main();
