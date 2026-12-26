import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";
import { previewNumbers } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "One\nTwo\nThree\nFour" });
	await session.run("select.all");
	await session.run("paragraph.numbering");
});

const place = (paragraph: number) => session.run("text.place", { paragraph });

function paragraphs() {
	return session.state().body.flatMap((block) => (block.kind === "paragraph" ? [block] : []));
}

function labels() {
	return paragraphs().map(({ list }) => list?.label ?? null);
}

/** How far each paragraph's text starts from the left edge of its column. */
function textStarts() {
	const lines = currentLayout().pages.flatMap((page) => page.lines);
	return lines.map(({ box }) => box.line.segments[0]?.left);
}

test("Restarting is one step to undo, and lists restarted twice count apart", async () => {
	await place(2);
	await session.run("list.restart");
	await place(4);
	await session.run("list.restart");
	expect(labels()).toEqual(["1.", "1.", "2.", "1."]);
	expect(session.state().undo.slice(0, 2)).toEqual(["Restart at 1", "Restart at 1"]);
	await session.run("list.continue");
	expect(labels()).toEqual(["1.", "1.", "2.", "3."]);
	await session.run("edit.undo");
	expect(labels()).toEqual(["1.", "1.", "2.", "1."]);
});

test("Continue Numbering needs a list of the same format before", async () => {
	await place(1);
	expect(session.state().disabled).toContain("list.continue");
	const continued = { how: "Continue from previous list" };
	await expect(session.run("list.set-value", continued)).rejects.toThrow("comes before");
	await place(3);
	expect(session.state().disabled).toContain("list.continue");
	await session.run("list.set-value", continued);
	expect(labels()).toEqual(["1.", "2.", "3.", "4."]);
});

test("Only whole numbers in range are taken", async () => {
	await place(2);
	for (const value of [1.5, -1, null, "2", 1e9]) {
		await expect(session.run("list.set-value", { value })).rejects.toThrow(
			"Set value to must be between 0 and 32767.",
		);
	}
	expect(previewNumbers(7)).toEqual(["7.", "8.", "9."]);
	expect(previewNumbers(Number.NaN)).toEqual([]);
});

test("The text starts where the list's indents, its tab stop or the end of its number put it", async () => {
	const adjust = (settings: object) => session.run("list.adjust-indents", { ...settings });
	await place(1);
	await adjust({ numberPosition: 10, textIndent: 60 });
	expect(textStarts()[1]).toBeCloseTo(60);
	await adjust({ tabStop: 40 });
	expect(textStarts()[1]).toBeCloseTo(40);
	await adjust({ followNumberWith: "Nothing" });
	const [, close = 0] = textStarts();
	expect(close).toBeGreaterThan(10);
	expect(close).toBeLessThan(30);
	await adjust({ followNumberWith: "Space" });
	expect(textStarts()[1]).toBeGreaterThan(close);
	expect(await session.run("dialog.settings", { command: "list.adjust-indents" })).toEqual({
		...{ numberPosition: 10, textIndent: 60, followNumberWith: "Space", tabStop: 40 },
	});
	await adjust({ tabStop: "off" });
	expect(paragraphs()[3]?.indent).toMatchObject({ left: 60, firstLine: -50 });
	await expect(adjust({ textIndent: -1 })).rejects.toThrow("between 0 and 1584 pt");
});
