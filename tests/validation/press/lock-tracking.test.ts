import { expect, test } from "vitest";
import {
	isOn,
	makeLine,
	openFile,
	place,
	placeAtEnd,
	problemAfter,
	random,
	readDocx,
	setting,
	textAt,
	word,
} from "./support.ts";
import { changesOf, disabledOf, makeReview, tracking } from "./support-review.ts";

const TRACK = "tracking.track-changes";

test("press.lock-tracking.just-mine", async () => {
	const values = random("press.lock-tracking.just-mine");
	const line = makeLine(values);
	const typed = `${word(values)} `;
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("tracking.just-mine");
	await tool.run("text.type", { text: typed });
	expect(changesOf(tool)).toEqual([["Inserted", "Guest", typed]]);
	expect(tool.state().mode).toBe("Reviewing");
	const saved = await tool.save();
	const docx = readDocx(saved);
	expect(docx.changes).toMatchObject([{ kind: "inserted", author: "Guest", text: typed }]);
	expect(isOn(setting(docx, "w:trackRevisions"))).toBe(false);
	expect((await openFile(saved)).state().mode).toBe("Editing");
});

test("press.lock-tracking.lock", async () => {
	const values = random("press.lock-tracking.lock");
	const review = makeReview(values);
	const locked = [TRACK, "tracking.mode", "tracking.accept-all", "tracking.reject-all"];
	const typed = values.pick([..."XYZ"]);
	const tool = await openFile(review.file);
	await tool.run("tracking.lock", { password: word(values) });
	await tool.run(TRACK).catch(() => undefined);
	expect(tracking(tool)).toBe(true);
	expect(disabledOf(tool, ...locked)).toEqual(locked);
	await placeAtEnd(tool, 1);
	await tool.run("text.type", { text: typed });
	expect(textAt(tool, 1)).toBe(review.all + typed);
	expect(changesOf(tool).at(-1)).toEqual(["Inserted", "Guest", typed]);
});

test("press.lock-tracking.unlock", async () => {
	const values = random("press.lock-tracking.unlock");
	const [password, other] = [word(values), word(values).toLowerCase()];
	const tool = await openFile(makeLine(values).file);
	await tool.run("tracking.lock", { password });
	const wrong = () => tool.run("tracking.unlock", { password: other });
	expect(await problemAfter(tool, wrong)).toBe("The password is incorrect.");
	expect(disabledOf(tool, TRACK)).toEqual([TRACK]);
	await tool.run("tracking.unlock", { password });
	expect(disabledOf(tool, TRACK)).toEqual([]);
	expect(tracking(tool)).toBe(true);
	await tool.run(TRACK);
	expect(tracking(tool)).toBe(false);
});

test("press.lock-tracking.saved", async () => {
	const values = random("press.lock-tracking.saved");
	const password = `${word(values)}${values.int(100, 999)}`;
	const tool = await openFile(makeLine(values).file);
	await tool.run("tracking.lock", { password });
	const saved = await tool.save();
	const docx = readDocx(saved);
	const attributes = setting(docx, "w:documentProtection")?.attributes ?? {};
	expect(attributes["w:edit"]).toBe("trackedChanges");
	expect(["1", "true", "on"]).toContain(attributes["w:enforcement"]);
	expect(attributes["w:hash"] ?? attributes["w:hashValue"] ?? "").not.toBe("");
	const settings = docx.text(docx.related(docx.main, "settings") ?? "");
	expect(settings.toLowerCase()).not.toContain(password.toLowerCase());
	const again = await openFile(saved);
	expect(again.state().mode).toBe("Reviewing");
	expect(disabledOf(again, TRACK)).toEqual([TRACK]);
});
