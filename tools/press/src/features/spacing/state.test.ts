import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { spacingActions } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

function spacings() {
	return session
		.state()
		.body.flatMap((block) => (block.kind === "paragraph" ? [block.spacing] : []));
}

/** The items of the Spacing menu that read as checked, and the names of the last two. */
function menu() {
	const items = spacingActions(session, session.state());
	return {
		checked: items.filter(({ checked }) => checked).map(({ label }) => label),
		space: items.slice(-2).map(({ label }) => label),
	};
}

test("The menu checks the line spacing that every selected paragraph has", async () => {
	await session.run("text.type", { text: "One\nTwo" });
	expect(menu().checked).toEqual([]);
	await session.run("paragraph.line-spacing", { lines: 1.15 });
	expect(menu().checked).toEqual(["1.15"]);
	await session.run("select.all");
	expect(menu().checked).toEqual([]);
	await session.run("paragraph.line-spacing", { lines: 3 });
	expect(menu().checked).toEqual(["3.0"]);
});

test("The items for the space are named after what they do now", async () => {
	expect(menu().space).toEqual(["Add Space Before Paragraph", "Remove Space After Paragraph"]);
	await session.run("paragraph.space-before");
	await session.run("paragraph.space-after");
	expect(menu().space).toEqual(["Remove Space Before Paragraph", "Add Space After Paragraph"]);
	expect(spacings()).toMatchObject([{ before: 12, after: 0 }]);
	await session.run("paragraph.space-after");
	expect(spacings()).toMatchObject([{ before: 12, after: 10 }]);
});

test("Each change is one step to undo, named after what it did", async () => {
	await session.run("paragraph.line-spacing", { lines: 2 });
	await session.run("paragraph.space-after");
	expect(session.state().undo).toEqual(["Remove Space After Paragraph", "Line Spacing"]);
	await session.run("edit.undo");
	expect(spacings()).toMatchObject([{ after: 8, line: { rule: "multiple", value: 2 } }]);
});

test("A line spacing the menu does not have is a problem and changes nothing", async () => {
	const before = spacings();
	for (const lines of [undefined, null, 0, 1.16, 1e9, "2"]) {
		await expect(session.run("paragraph.line-spacing", { lines })).rejects.toThrow(
			"lines must be one of 1.0, 1.15, 1.5, 2.0, 2.5, 3.0.",
		);
	}
	await expect(session.run("paragraph.space-before", { on: 1 })).rejects.toThrow(
		"on must be true or false.",
	);
	expect(spacings()).toEqual(before);
	expect(session.state().undo).toEqual([]);
});
