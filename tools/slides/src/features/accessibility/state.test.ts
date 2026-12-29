// @vitest-environment node
import type { SlidesAccessibilityReport } from "@openware/tool-sdk/headless";
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let session: ReturnType<typeof createSession>;

const current = () => session.state().slides[(session.state().current ?? 1) - 1];
const title = () => current()?.objects.find(({ placeholder }) => placeholder === "title");

/** What the check finds, each as its kind and what it is about. */
async function found(): Promise<string[]> {
	const report = await session.run("review.check-accessibility");
	return (report as SlidesAccessibilityReport).issues.map(({ kind, slide, object }) =>
		[kind, slide, ...(object === null ? [] : [object])].join(" / "),
	);
}

/** Starts a presentation with one slide of the Blank layout. */
beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("slide.layout", { layout: "Blank" });
	await session.run("select.all");
	await session.run("edit.delete");
});

it("finds a missing title, and none once it is given", async () => {
	expect(await found()).toEqual(["Missing slide title / 1"]);
	expect(session.state()).toMatchObject({
		taskPane: "Accessibility",
		accessibility: "Accessibility: Investigate",
	});
	await session.run("review.add-slide-title");
	expect(session.state().selection.editing).toBe(title()?.name);
	await session.run("text.type", { text: "Overview" });
	expect(await found()).toEqual([]);
	expect(session.state().accessibility).toBe("Accessibility: Good to go");
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["review.add-slide-title", "review.add-hidden-slide-title"]),
	);
});

it("moves one empty title above the slide and back in a step each", async () => {
	await session.run("review.add-hidden-slide-title");
	const hidden = title();
	expect((hidden?.top ?? 0) + (hidden?.height ?? 0)).toBeLessThanOrEqual(0);
	await session.run("review.add-hidden-slide-title");
	expect(title()).toEqual(hidden);
	await session.run("review.add-slide-title");
	expect(title()?.top).toBeGreaterThanOrEqual(0);
	expect(current()?.objects).toHaveLength(1);
	await session.run("edit.undo");
	expect(title()).toEqual(hidden);
	await session.run("edit.undo");
	expect(current()?.objects).toHaveLength(0);
});

it("tells of objects without a description unless they are decorative or hidden", async () => {
	const name = await session.run("shape.draw", { shape: "Oval", x: 100, y: 100 });
	const issue = `Missing alternative text / 1 / ${name}`;
	expect(await found()).toContain(issue);
	await session.run("object.decorative", { on: true });
	expect(await found()).not.toContain(issue);
	await session.run("edit.undo");
	await session.run("object.hide-all");
	expect(await found()).not.toContain(issue);
	await session.run("object.show-all");
	await session.run("object.alt-text", { text: "  " });
	expect(await found()).toContain(issue);
	await session.run("object.alt-text", { text: "A ball" });
	expect(await found()).not.toContain(issue);
});

it("holds a group to one description of its own", async () => {
	const names = [
		await session.run("shape.draw", { shape: "Oval", x: 100, y: 100 }),
		await session.run("shape.draw", { shape: "Rectangle", x: 300, y: 100 }),
	];
	await session.run("object.select", { objects: names });
	await session.run("arrange.group");
	const [group] = session.state().selection.objects;
	expect(await found()).toEqual([
		`Missing alternative text / 1 / ${group}`,
		"Missing slide title / 1",
	]);
});

it("asks less contrast of large text, and measures it against the background without a fill", async () => {
	const name = await session.run("shape.draw", { shape: "Rectangle", x: 100, y: 100 });
	await session.run("shape.no-fill");
	await session.run("text.edit", { object: name });
	await session.run("text.type", { text: "Faint" });
	await session.run("object.select", { objects: [name] });
	// 3.54:1 on white.
	await session.run("text.font-colour", { colour: "#888888" });
	await session.run("text.font-size", { size: 17 });
	const issue = `Hard-to-read text contrast / 1 / ${name}`;
	expect(await found()).toContain(issue);
	await session.run("text.font-size", { size: 18 });
	expect(await found()).not.toContain(issue);
	await session.run("text.font-size", { size: 14 });
	await session.run("text.bold");
	expect(await found()).not.toContain(issue);
	await session.run("text.font-size", { size: 13 });
	expect(await found()).toContain(issue);
	await session.run("shape.fill", { colour: "#000000" });
	expect(await found()).not.toContain(issue);
});

it("finds titles that differ in capitals alone", async () => {
	await session.run("review.add-slide-title");
	await session.run("text.type", { text: "Plan" });
	await session.run("slide.duplicate");
	await session.run("text.edit", { object: title()?.name });
	await session.run("text.select", { start: 0, end: 4 });
	await session.run("text.type", { text: "PLAN" });
	expect(await found()).toEqual(["Duplicate slide title / 1", "Duplicate slide title / 2"]);
});

it("moves the selected object through the reading order up to its ends", async () => {
	const [upper, lower] = [
		await session.run("shape.draw", { shape: "Oval", x: 100, y: 0 }),
		await session.run("shape.draw", { shape: "Oval", x: 100, y: 200 }),
	];
	const order = () => current()?.objects.map(({ name }) => name);
	await session.run("review.reading-order-pane");
	expect(session.state().taskPane).toBe("Reading Order");
	expect(session.state().disabled).toContain("review.reading-order-down");
	await session.run("review.reading-order-up");
	expect(order()).toEqual([lower, upper]);
	expect(await found()).toContain("Check reading order / 1");
	expect(session.state().disabled).toContain("review.reading-order-up");
	await session.run("review.reading-order-down");
	expect(order()).toEqual([upper, lower]);
	expect(await found()).not.toContain("Check reading order / 1");
	await session.run("select.none");
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["review.reading-order-up", "review.reading-order-down"]),
	);
});

it("waits where it has no use, and answers bad input with a problem", async () => {
	expect(session.state().disabled).toContain("review.recheck");
	await expect(session.run("review.reading-order-pane", { on: "yes" })).rejects.toThrow();
	expect(session.state().taskPane).toBeNull();
	await found();
	expect(session.state().disabled).not.toContain("review.recheck");
	await session.run("view.slide-sorter");
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["review.check-accessibility", "review.add-slide-title"]),
	);
	await session.run("view.slide-master");
	expect(session.state().disabled).toContain("review.check-accessibility");
});
