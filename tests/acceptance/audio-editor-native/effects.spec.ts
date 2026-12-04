import { type Audio, clippedSamples, peakDb, sameSamples } from "@openware/e2e/audio";
import type { NativeLocator, NodeRef } from "@openware/e2e/native";
import {
	type App,
	applyEffect,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	expectStatus,
	exportAudio,
	fixtureAudio,
	importEach,
	input,
	menuItem,
	press,
	selectAll,
	setControl,
	TOLERANCE,
	test,
} from "./support.ts";

const AMPLIFY: [string, ...string[]] = ["Effect", "Volume and Compression", "Amplify"];

/** Opens Amplify from the Effect menu and returns its dialog once shown. */
async function openAmplify(app: App): Promise<NativeLocator> {
	await choose(app, ...AMPLIFY);
	const window = dialog(app, "Amplify");
	await window.waitFor("visible");
	return window;
}

/** The value of a spinbutton in `scope`. */
async function numberIn(scope: NativeLocator, name: string): Promise<number> {
	return scope.getByRole("spinbutton", { name }).value();
}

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

/** Expects two decoded files to hold the same samples at the same rate. */
function expectMatches(actual: Audio, expected: Audio): void {
	expect(actual.sampleRate).toBe(expected.sampleRate);
	expect(actual.channels).toHaveLength(expected.channels.length);
	for (const [i, samples] of expected.channels.entries()) {
		const same = sameSamples(actual.channels[i] ?? new Float32Array(), samples);
		expect(same, `channel ${i} matches sample for sample`).toBe(true);
	}
}

test("audio.effects.amplify", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, AMPLIFY, { "Amplification (dB)": 6 });
	const audio = await exportAudio(app);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "peak");
	expect(clippedSamples(audio)).toBe(0);
});

test("audio.effects.new-peak", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	const window = await openAmplify(app);
	await expect.poll(() => numberIn(window, "Amplification (dB)")).toBeCloseTo(6.021, 3);
	await setControl(window, "New Peak Amplitude (dB)", -12);
	await expect.poll(() => numberIn(window, "Amplification (dB)")).toBeCloseTo(-5.979, 3);
	await button(window, "Apply").click();
	await window.waitFor("detached");
	expectNear(peakDb(await exportAudio(app)), -12, TOLERANCE.level, "peak");
});

test("audio.effects.clipping", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	const window = await openAmplify(app);
	const apply = button(window, "Apply");
	await setControl(window, "Amplification (dB)", 10);
	await expect.poll(() => apply.isEnabled()).toBe(false);
	await setControl(window, "Allow clipping", true);
	await expect.poll(() => apply.isEnabled()).toBe(true);
	await apply.click();
	await window.waitFor("detached");
	const audio = await exportAudio(app);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "peak");
	expect(clippedSamples(audio)).toBeGreaterThan(0);
});

test("audio.effects.nothing-selected", async ({ app }) => {
	await importEach(app, "tone.wav");
	await choose(app, ...AMPLIFY);
	const notice = dialog(app, "No audio selected");
	await notice.waitFor("visible");
	await expect.poll(() => shownText(app, notice)).toContain("Amplify");
	await expect.poll(() => shownText(app, notice)).toContain("Ctrl + A");
	await button(notice, "OK").click();
	await notice.waitFor("detached");
	expectNear(peakDb(await exportAudio(app)), -6.02, TOLERANCE.level, "peak");
});

test("audio.effects.repeat", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, AMPLIFY, { "Amplification (dB)": -6 });
	await press(app, "ControlOrMeta+R");
	await button(app, "Effect").click();
	await expect.poll(() => menuItem(app, "Repeat Amplify").isVisible()).toBe(true);
	await input.press("Escape");
	expectNear(peakDb(await exportAudio(app)), -18.06, TOLERANCE.level, "peak");
});

test("audio.effects.undo", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, AMPLIFY, { "Amplification (dB)": 6 });
	await press(app, "ControlOrMeta+Z");
	expectMatches(await exportAudio(app), await fixtureAudio("tone.wav"));
});

test("audio.effects.presets", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	const window = await openAmplify(app);
	await setControl(window, "Amplification (dB)", -6);
	await button(window, "Presets and settings").click();
	await menuItem(app, "Save Preset").click();
	const naming = dialog(app, "Save Preset");
	await naming.waitFor("visible");
	await naming.getByRole("textbox", { name: "Preset name" }).fill("Quieter", "");
	await button(naming, "OK").click();
	await naming.waitFor("detached");
	await button(window, "Cancel").click();
	await window.waitFor("detached");
	const again = await openAmplify(app);
	await button(again, "Presets and settings").click();
	await menuItem(app, "User Presets").click();
	await menuItem(app, "Quieter").click();
	await expect.poll(() => numberIn(again, "Amplification (dB)")).toBeCloseTo(-6, 1);
});

test("audio.effects.preview", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	const window = await openAmplify(app);
	await setControl(window, "Amplification (dB)", -6);
	await button(window, "Preview").click();
	await expectStatus(app, "Playing.");
	await expectStatus(app, "Stopped.");
	await button(window, "Cancel").click();
	await window.waitFor("detached");
	expectNear(peakDb(await exportAudio(app)), -6.02, TOLERANCE.level, "peak");
});
