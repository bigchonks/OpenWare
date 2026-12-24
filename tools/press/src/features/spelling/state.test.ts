import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

const flagged = () => session.state().misspellings.map(({ word }) => word);
const place = (paragraph: number, offset: number) =>
	session.run("text.place", { paragraph, offset });

function texts(): string[] {
	return session
		.state()
		.body.flatMap((block) =>
			block.kind === "paragraph" ? [block.runs.map((run) => run.text).join("")] : [],
		);
}

beforeEach(async () => {
	session = await createSession();
});

test("Flags a word once a space follows it or the cursor has left it", async () => {
	await session.run("text.type", { text: "alfabet" });
	expect(flagged()).toEqual([]);
	await session.run("text.type", { text: " " });
	expect(flagged()).toEqual(["alfabet"]);
	await session.run("text.type", { text: "elefant" });
	expect(flagged()).toEqual(["alfabet"]);
	await place(1, 0);
	expect(flagged()).toEqual(["alfabet", "elefant"]);
});

test("An error ignored once stays so while the text around it changes, and until the document closes", async () => {
	await session.run("text.type", { text: "An alfabet and an alfabet here" });
	await place(1, 4);
	await session.run("review.ignore-spelling");
	expect(session.state().misspellings).toMatchObject([{ start: 18 }]);
	await place(1, 0);
	await session.run("text.type", { text: "Well\n" });
	expect(session.state().misspellings).toMatchObject([{ paragraph: 2, start: 18 }]);
	await session.run("file.new", { unsaved: "discard" });
	await session.run("text.type", { text: "An alfabet here" });
	expect(flagged()).toEqual(["alfabet"]);
});

test("Change All keeps the cursor after the word it was at, and is one change", async () => {
	await session.run("text.type", { text: "alfabet or alfabet now" });
	await place(1, 13);
	expect(await session.run("review.change-all-spelling", { to: "letter" })).toBe(2);
	expect(texts()).toEqual(["letter or letter now"]);
	expect(session.state().selection.cursor).toMatchObject({ paragraph: 1, offset: 16 });
	expect(session.state().undo[0]).toBe("Change All");
	await session.run("edit.undo");
	expect(texts()).toEqual(["alfabet or alfabet now"]);
});

test("Changing without a word takes the first suggestion", async () => {
	await session.run("text.type", { text: "One alfabet here" });
	await place(1, 5);
	await session.run("review.change-spelling");
	expect(texts()).toEqual(["One alphabet here"]);
});

test("A change to nothing is a problem and changes nothing", async () => {
	await session.run("text.type", { text: "One alfabet here" });
	await place(1, 5);
	await expect(session.run("review.change-spelling", { to: " " })).rejects.toThrow("Type a word");
	expect(texts()).toEqual(["One alfabet here"]);
});

test("Away from an error its commands are disabled and it has no suggestions", async () => {
	await session.run("text.type", { text: "One alfabet here" });
	await place(1, 1);
	const { disabled } = session.state();
	expect(disabled).toContain("review.change-spelling");
	expect(disabled).toContain("review.ignore-all-spelling");
	expect(disabled).toContain("review.delete-repeated-word");
	await expect(session.run("review.spelling-suggestions")).rejects.toThrow(
		"There is no spelling error here.",
	);
	const error = await session.run("review.spelling-suggestions", { paragraph: 1, offset: 6 });
	expect(error).toMatchObject({ word: "alfabet", start: 4 });
});

test("Next Misspelling goes round the document from the selected error", async () => {
	await session.run("text.type", { text: "alfabet and elefant now" });
	const starts = [];
	for (let count = 0; count < 3; count += 1) {
		starts.push(await session.run("review.next-misspelling"));
	}
	expect(starts).toMatchObject([{ start: 0 }, { start: 12 }, { start: 0 }]);
});
