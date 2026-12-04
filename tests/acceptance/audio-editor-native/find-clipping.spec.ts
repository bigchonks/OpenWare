import type { NativeLocator, NodeRef } from "@openware/e2e/native";
import {
	type App,
	applyEffect,
	button,
	choose,
	dialog,
	expect,
	expectTracks,
	importEach,
	type Span,
	selectAll,
	spans,
	test,
	trackNames,
} from "./support.ts";

/** Reading hundreds of labels over the accessibility bus takes longer than the default poll. */
const MANY_LABELS = { timeout: 30_000 };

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

test("audio.find-clipping.runs", async ({ app }) => {
	await importEach(app, "clipped.wav");
	await selectAll(app);
	await applyEffect(app, ["Analyze", "Find Clipping"]);
	let labels: Span[] = [];
	await expect
		.poll(async () => {
			labels = await spans(app, "Clipping");
			return labels.length;
		}, MANY_LABELS)
		.toBe(880);
	expect((await trackNames(app)).filter((name) => name !== "clipped")).toEqual(["Clipping"]);
	expect(labels.every((label) => label.name === "Clipped")).toBe(true);
	expect(labels[0]?.start).toBeLessThanOrEqual(0.002);
});

test("audio.find-clipping.none", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await choose(app, "Analyze", "Find Clipping");
	const window = dialog(app, "Find Clipping");
	await window.waitFor("visible");
	await button(window, "Apply").click();
	await expect
		.poll(() => shownText(app, app.getByRole(["dialog", "alert"])))
		.toMatch(/no clipping/i);
	await expectTracks(app, ["tone"]);
});
