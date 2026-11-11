import {
	button,
	choose,
	dialog,
	expect,
	expectSpans,
	expectTracks,
	importEach,
	selectTime,
	settle,
	test,
} from "./support.ts";

const AFTER_DELETE = ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"];

test("audio.recovery.recover", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.25, end: 0.75 });
	await choose(app, "Edit", "Delete");
	await expectSpans(app, "tone", AFTER_DELETE);
	await settle();
	await app.kill();
	const again = await app.reopen();
	const recover = dialog(again, "Recover projects");
	await recover.waitFor("visible", 30_000);
	await button(recover, "Recover").click();
	await recover.waitFor("hidden");
	await expectSpans(again, "tone", AFTER_DELETE);
	await again.kill();
});

test("audio.recovery.discard", async ({ app }) => {
	await importEach(app, "tone.wav");
	await settle();
	await app.kill();
	const first = await app.reopen();
	const recover = dialog(first, "Recover projects");
	await recover.waitFor("visible", 30_000);
	await button(recover, "Discard").click();
	await recover.waitFor("hidden");
	await first.close();
	const again = await first.reopen();
	await button(again, "Import audio").waitFor("visible", 30_000);
	await expectTracks(again, []);
	await settle(1000);
	expect(await dialog(again, "Recover projects").count()).toBe(0);
	await again.kill();
});
