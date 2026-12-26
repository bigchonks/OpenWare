import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const HOSTILE = [null, 1, "yes", "x".repeat(100_000), Number.NaN, [], {}];

/** Three paragraphs, the first and last in Heading 1. */
async function sessionWithHeadings() {
	const session = await createSession();
	await session.run("text.type", { text: "Plan" });
	await session.run("style.heading", { level: 1 });
	await session.run("text.type", { text: "\nText\nEnd" });
	await session.run("style.heading", { level: 1 });
	return session;
}

test("Options that a command cannot take are problems and change nothing", async () => {
	const session = await sessionWithHeadings();
	const before = session.state();
	const calls = [
		...HOSTILE.map((on) => ["style.pane", { on }] as const),
		...HOSTILE.map((show) => ["style.pane-options", { show }] as const),
		...HOSTILE.map((sort) => ["style.pane-options", { sort }] as const),
		...HOSTILE.map((showPreview) => ["style.pane-options", { showPreview }] as const),
		...HOSTILE.map((style) => ["style.select-all", { style }] as const),
		["style.select-all", {}] as const,
	];
	for (const [id, args] of calls) {
		await expect(
			session.run(id, args),
			`${id} ${JSON.stringify(args)?.slice(0, 40)}`,
		).rejects.toThrow();
	}
	const { body, undo, selection, stylesPane } = session.state();
	expect({ body, undo, selection, stylesPane }).toEqual({
		body: before.body,
		undo: before.undo,
		selection: before.selection,
		stylesPane: null,
	});
});

test("The pane opens and closes, takes the place of another and stays shut in Read Mode", async () => {
	const session = await createSession();
	await session.run("style.pane");
	expect(session.state().taskPane).toBe("Styles");
	expect(session.state().pressed).toContain("Styles Pane");
	await session.run("style.pane", { on: true });
	expect(session.state().taskPane).toBe("Styles");
	await session.run("style.pane");
	expect(session.state()).toMatchObject({ taskPane: null, stylesPane: null });
	await session.run("view.read-mode", { on: true });
	await session.run("style.pane");
	expect(session.state().taskPane).toBeNull();
	await session.run("view.read-mode", { on: false });
});

test("What is done after selecting every instance of a style applies to each", async () => {
	const session = await sessionWithHeadings();
	expect(await session.run("style.select-all", { style: "heading 1" })).toBe(2);
	await session.run("text.bold");
	const bold = session
		.state()
		.body.flatMap((block) => (block.kind === "paragraph" ? [block.runs[0]?.bold] : []));
	expect(bold[0]).toBe(bold[2]);
	expect(bold[1]).not.toBe(bold[0]);
	await expect(session.run("style.select-all", { style: "Quote" })).rejects.toThrow(
		"Quote is not used in this document.",
	);
});

test("A character style's instances are its text", async () => {
	const session = await createSession();
	await session.run("text.type", { text: "one two" });
	await session.run("select.all");
	await session.run("style.apply", { style: "Strong" });
	expect(await session.run("style.select-all", { style: "Strong" })).toBe(1);
	expect(session.state().selection.ranges).toMatchObject([{ start: 0, end: 7 }]);
});

test("The options are kept with the document and not in the steps to undo", async () => {
	const session = await sessionWithHeadings();
	const { undo } = session.state();
	const options = {
		...{ show: "In use", sort: "By type", paragraphFormatting: true, fontFormatting: true },
		...{ bulletFormatting: true, showNextHeading: false, hideBuiltInName: true },
		...{ showPreview: true, disableLinked: true },
	};
	await session.run("style.pane-options", options);
	expect(session.state().undo).toEqual(undo);
	const file = await session.save();
	const reopened = await createSession();
	expect(await reopened.run("dialog.settings", { command: "style.pane-options" })).toMatchObject({
		show: "Recommended",
		disableLinked: false,
	});
	await reopened.open([file]);
	expect(await reopened.run("dialog.settings", { command: "style.pane-options" })).toEqual(options);
});

test("Formatting set beside styles is listed after them once it is asked for", async () => {
	const session = await createSession();
	await session.run("text.type", { text: "Plan" });
	await session.run("select.all");
	await session.run("text.bold");
	await session.run("paragraph.align-centre");
	await session.run("paragraph.bullets");
	await session.run("style.pane", { on: true });
	const styles = session.state().stylesPane ?? [];
	await session.run("style.pane-options", { fontFormatting: true });
	const withFont = session.state().stylesPane ?? [];
	expect(withFont.slice(0, styles.length)).toEqual(styles);
	expect(withFont.slice(styles.length)).toEqual(["Bold"]);
	await session.run("style.pane-options", {
		...{ fontFormatting: false, paragraphFormatting: true, bulletFormatting: true },
	});
	const others = (session.state().stylesPane ?? []).slice(styles.length);
	expect(others.join()).toContain("Centred");
	expect(others.some((name) => name.startsWith("Bulleted"))).toBe(true);
});
