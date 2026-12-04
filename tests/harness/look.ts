import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { chromium } from "@playwright/test";

// Takes pictures of a browser tool for whoever is building it: opens the tool in the shell, gives
// it the plan's files through its headless session, runs the plan's commands, and saves a picture
// of the window at each of the plan's times. It decides nothing. The miner's `look` command runs it
// with OPENWARE_LOOK naming the plan and writes what it prints to the agent.

interface Plan {
	origin: string;
	tool: string;
	files: string[];
	run: { command: string; args: Record<string, unknown> }[];
	shots: { after: number; path: string }[];
	result: string;
}

interface Result {
	session: boolean;
	ran: string[];
	problems: string[];
	shots: string[];
}

const plan = JSON.parse(readFileSync(process.env.OPENWARE_LOOK ?? "", "utf8")) as Plan;
const result: Result = { session: false, ran: [], problems: [], shots: [] };

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
	page.on("pageerror", (error) => result.problems.push(`error: ${error.message.slice(0, 300)}`));
	page.on("console", (message) => {
		// A file the shell asks for and does not find is the shell's, not the tool's.
		const text = message.text();
		if (message.type() === "error" && !text.startsWith("Failed to load resource")) {
			result.problems.push(`console: ${text.slice(0, 300)}`);
		}
	});
	// The files are handed over as downloads from the tool's own address, as large as a person's
	// files are: a three-minute song does not fit in a message to the page.
	await page.route(/\/__openware_look__\/\d+$/, (route) => {
		const index = Number(route.request().url().split("/").pop());
		const path = plan.files[index];
		return path === undefined
			? route.fulfill({ status: 404 })
			: route.fulfill({ path, headers: { "access-control-allow-origin": "*" } });
	});
	await page.goto(`${plan.origin}/t/${plan.tool}`);
	const element = await page.locator(`iframe[data-tool="${plan.tool}"]`).elementHandle();
	const frame = await element?.contentFrame();
	if (!frame) throw new Error("The tool's frame did not load");
	result.session = await frame
		.waitForFunction(() => "__openwareSession" in globalThis, undefined, { timeout: 15_000 })
		.then(() => true)
		.catch(() => false);
	if (result.session) {
		const files = plan.files.map((path) => basename(path));
		// The commands are started and left to run, as a person's click is: a picture taken while
		// one is still at work shows what the person would see then.
		await frame.evaluate(
			({ files, run }) => {
				interface Session {
					open(files: { name: string; bytes: Uint8Array }[]): Promise<void>;
					run(command: string, args: Record<string, unknown>): Promise<unknown>;
				}
				const scope = globalThis as unknown as {
					__openwareSession: Session;
					__openwareLook: string[];
				};
				scope.__openwareLook = [];
				const fetched = Promise.all(
					files.map(async (name, index) => {
						const response = await fetch(`/__openware_look__/${index}`);
						if (!response.ok) throw new Error(`${name} could not be read`);
						return { name, bytes: new Uint8Array(await response.arrayBuffer()) };
					}),
				);
				void fetched
					.then(async (given) => {
						if (given.length > 0) await scope.__openwareSession.open(given);
						for (const step of run) {
							await scope.__openwareSession.run(step.command, step.args);
							scope.__openwareLook.push(step.command);
						}
						scope.__openwareLook.push("");
					})
					.catch((error: unknown) => {
						scope.__openwareLook.push(`failed: ${String(error).slice(0, 300)}`);
					});
			},
			{ files, run: plan.run },
		);
	}
	const started = Date.now();
	for (const shot of [...plan.shots].sort((a, b) => a.after - b.after)) {
		const wait = started + shot.after * 1000 - Date.now();
		if (wait > 0) await page.waitForTimeout(wait);
		await page.screenshot({ path: shot.path });
		result.shots.push(shot.path);
	}
	if (result.session) {
		const noted = await frame.evaluate(
			() => (globalThis as unknown as { __openwareLook: string[] }).__openwareLook,
		);
		result.ran = noted.filter((entry) => entry !== "" && !entry.startsWith("failed: "));
		result.problems.push(...noted.filter((entry) => entry.startsWith("failed: ")));
		if (!noted.includes("") && !noted.some((entry) => entry.startsWith("failed: "))) {
			result.problems.push(
				"the files were still opening, or a command still running, at the last picture",
			);
		}
	}
} catch (error) {
	result.problems.push(`error: ${String(error).slice(0, 300)}`);
} finally {
	await browser.close();
	writeFileSync(plan.result, JSON.stringify(result));
}
