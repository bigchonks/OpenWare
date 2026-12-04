import { rmsDb, sameSamples } from "@openware/e2e/audio";
import type { NativeLocator, NodeRef } from "@openware/e2e/native";
import {
	type App,
	applyEffect,
	button,
	choose,
	dialog,
	expect,
	exportAudio,
	fixtureAudio,
	importEach,
	selectAll,
	selectTime,
	test,
} from "./support.ts";

const NOISE_REDUCTION: [string, ...string[]] = [
	"Effect",
	"Noise Removal and Repair",
	"Noise Reduction",
];

/** Every name, description and text shown in an object and the objects inside it, joined. */
async function shownText(app: App, scope: NativeLocator): Promise<string> {
	const parts: string[] = [];
	const visit = async (ref: NodeRef): Promise<void> => {
		parts.push(await app.atspi.name(ref), await app.atspi.description(ref));
		if ((await app.atspi.interfaces(ref)).includes("org.a11y.atspi.Text"))
			parts.push(await app.atspi.text(ref));
		for (const child of await app.atspi.children(ref).catch(() => [])) await visit(child);
	};
	for (const ref of await scope.all()) await visit(ref);
	return parts.join(" ");
}

test("audio.noise-reduction.reduce", async ({ app }) => {
	await importEach(app, "noisy.wav");
	await selectTime(app, { track: "noisy", start: 0, end: 0.5 });
	await choose(app, ...NOISE_REDUCTION);
	const window = dialog(app, "Noise Reduction");
	await button(window, "Get Noise Profile").click();
	await window.waitFor("detached");
	await selectAll(app);
	await applyEffect(app, NOISE_REDUCTION, { "Noise reduction (dB)": 12 });
	const audio = await exportAudio(app);
	const noisy = await fixtureAudio("noisy.wav");
	const [noise, tone] = [
		{ start: 0, end: 0.4 },
		{ start: 0.7, end: 1.3 },
	];
	expect(rmsDb(noisy, noise) - rmsDb(audio, noise), "fall of the noise").toBeGreaterThanOrEqual(9);
	expect(Math.abs(rmsDb(audio, tone) - rmsDb(noisy, tone)), "change of the tone").toBeLessThan(1);
});

test("audio.noise-reduction.no-profile", async ({ app }) => {
	await importEach(app, "noisy.wav");
	await selectAll(app);
	await choose(app, ...NOISE_REDUCTION);
	const window = dialog(app, "Noise Reduction");
	await button(window, "Apply").click();
	const alert = window.getByRole("alert");
	await alert.waitFor("visible");
	await expect.poll(() => shownText(app, alert)).toMatch(/noise profile/i);
	await button(window, "Cancel").click();
	await window.waitFor("detached");
	const audio = await exportAudio(app);
	const noisy = await fixtureAudio("noisy.wav");
	expect(audio.channels).toHaveLength(1);
	const same = sameSamples(
		audio.channels[0] ?? new Float32Array(),
		noisy.channels[0] ?? new Float32Array(),
	);
	expect(same, "the audio is unchanged").toBe(true);
});
