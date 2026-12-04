import { type Audio, peakDb, sameSamples } from "@openware/e2e/audio";
import type { NativeLocator, NodeRef } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	exportAudio,
	fixtureAudio,
	importEach,
	selectTime,
	TOLERANCE,
	test,
} from "./support.ts";

const REPAIR: [string, ...string[]] = ["Effect", "Noise Removal and Repair", "Repair"];

const samples = (audio: Audio): Float32Array => audio.channels[0] ?? new Float32Array();

/** Every name, description and text shown by the matches of `scope` and everything inside them. */
async function shownText(app: App, scope: NativeLocator): Promise<string> {
	const parts: string[] = [];
	const visit = async (ref: NodeRef): Promise<void> => {
		parts.push(await app.atspi.name(ref), await app.atspi.description(ref));
		if ((await app.atspi.interfaces(ref)).includes("org.a11y.atspi.Text"))
			parts.push(await app.atspi.text(ref));
		for (const child of await app.atspi.children(ref).catch(() => [])) await visit(child);
	};
	for (const ref of await scope.all()) await visit(ref);
	return parts.filter((part) => part !== "").join("\n");
}

test("audio.repair.click", async ({ app }) => {
	await importEach(app, "clicks.wav");
	await selectTime(app, { track: "clicks", start: 0.2499, end: 0.2501 });
	await choose(app, ...REPAIR);
	const audio = await exportAudio(app);
	expect(peakDb(audio, { start: 0.2495, end: 0.2505 })).toBeLessThan(20 * Math.log10(0.55));
	expectNear(peakDb(audio, { start: 0.499, end: 0.501 }), 0, TOLERANCE.level, "click at 0.5 s");
	expectNear(peakDb(audio, { start: 0.749, end: 0.751 }), 0, TOLERANCE.level, "click at 0.75 s");
});

test("audio.repair.too-long", async ({ app }) => {
	await importEach(app, "clicks.wav");
	await selectTime(app, { track: "clicks", start: 0.2, end: 0.3 });
	await choose(app, ...REPAIR);
	const message = dialog(app, "Repair");
	await message.waitFor("visible");
	await expect.poll(() => shownText(app, message)).toContain("128");
	await button(message, "OK").click();
	await message.waitFor("detached");
	const audio = await exportAudio(app);
	expect(sameSamples(samples(audio), samples(await fixtureAudio("clicks.wav")))).toBe(true);
});
