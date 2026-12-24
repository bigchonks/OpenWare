import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

/** The width between the margins of a new document's A4 page. */
const COLUMN = 451.3;
const LONG = "The quick brown fox jumps over the lazy dog. ".repeat(4).trim();

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

/** The lines of the document, each with where its last character that is no space ends. */
function shownLines() {
	return currentLayout().pages.flatMap(({ lines }) =>
		lines.map(({ box: { line } }) => {
			const characters = line.segments.flatMap(({ left, text, advances }) => {
				let x = left;
				return advances.map((advance, index) => {
					x += advance;
					return { text: text.charAt(index), right: x };
				});
			});
			const last = characters.findLast(({ text }) => text.trim() !== "");
			return { segments: line.segments, right: last?.right ?? 0 };
		}),
	);
}

function alignments(): string[] {
	return session.state().body.flatMap((block) => (block.kind === "paragraph" ? [block.align] : []));
}

test("Distributed text reaches both edges in every line, by its characters as well as its spaces", async () => {
	await session.run("text.type", { text: `${LONG} The end` });
	await session.run("paragraph.distribute");
	const lines = shownLines();
	expect(lines.length).toBeGreaterThan(1);
	for (const { segments, right } of lines) {
		expect(segments[0]?.left).toBe(0);
		expect(segments[0]?.letterSpacing).toBeGreaterThan(0);
		expect(right).toBeCloseTo(COLUMN, 0);
	}
});

test("Justified text reaches both edges but in the paragraph's last line", async () => {
	await session.run("text.type", { text: `A line of its own \v${LONG}` });
	await session.run("paragraph.justify");
	const lines = shownLines();
	const last = lines.pop();
	expect(lines.length).toBeGreaterThan(1);
	for (const { right } of lines) expect(right).toBeCloseTo(COLUMN, 0);
	expect(last?.right).toBeLessThan(COLUMN - 1);
});

test("Text with nothing to spread stays at the left edge", async () => {
	await session.run("text.type", { text: "I" });
	await session.run("paragraph.distribute");
	expect(shownLines()[0]?.segments[0]).toMatchObject({ left: 0, letterSpacing: 0 });
});

test("A selection that ends before a paragraph's first character leaves that paragraph alone", async () => {
	await session.run("text.type", { text: "One\nTwo\nThree" });
	await session.run("text.select", { paragraph: 1, start: 0, to: 3, end: 0 });
	await session.run("paragraph.align-centre");
	expect(alignments()).toEqual(["centre", "centre", "left"]);
});

test("Aligning a paragraph is one step to undo and keeps the format chosen for what is typed next", async () => {
	await session.run("text.bold");
	await session.run("paragraph.align-right");
	expect(session.state().undo).toEqual(["Align Right"]);
	expect(session.state().pressed).toEqual(["Bold", "Align Right", "Print Layout"]);
	await session.run("edit.undo");
	expect(alignments()).toEqual(["left"]);
});

test("No alignment applies while Viewing", async () => {
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toContain("paragraph.align-centre");
	await session.run("paragraph.align-centre");
	expect(alignments()).toEqual(["left"]);
});
