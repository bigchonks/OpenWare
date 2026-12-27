// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import { createFakePlatform } from "@openware/tool-sdk/testing";
import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const PATH = "custom-dictionary.json";

function device() {
	return createFakePlatform({ capabilities: ["session.state", "storage.scratch"] });
}

/** A session with a text whose misspelt words are alfabet and elefant. */
async function misspelt(...platform: Parameters<typeof createSession>): Promise<Session> {
	const session = await createSession(...platform);
	await session.run("text.type", { text: "An alfabet and an elefant here." });
	return session;
}

const flagged = (session: Session) => session.state().misspellings.map(({ word }) => word);

const change = (session: Session, args: Record<string, unknown>) =>
	session.run("review.custom-dictionary", args);

test("Words stay on this device for later sessions", async () => {
	const { openware } = device();
	const session = await misspelt(openware);
	await change(session, { add: "Alfabet" });
	expect(flagged(session)).toEqual(["elefant"]);
	const later = await createSession(openware);
	expect(await later.run("review.custom-dictionary")).toEqual(["Alfabet"]);
	expect(flagged(later)).toEqual(["elefant"]);
});

test("A kept file that is damaged gives the words that make sense", async () => {
	const { openware, scratch } = device();
	const keep = (text: string) => scratch.set(PATH, new TextEncoder().encode(text).buffer);
	keep('["alfabet", 5, "two words", ""]');
	expect(await (await createSession(openware)).run("review.custom-dictionary")).toEqual([
		"alfabet",
	]);
	keep('["alfab');
	expect(await (await createSession(openware)).run("review.custom-dictionary")).toEqual([]);
});

test("A problem changes nothing, not even what came with it", async () => {
	const session = await createSession();
	await expect(change(session, { add: "alfabet", delete: "elefant" })).rejects.toThrow(
		"elefant is not in the dictionary.",
	);
	await expect(change(session, { add: "a".repeat(101) })).rejects.toThrow("at most 100");
	await expect(change(session, { add: 5 })).rejects.toThrow("must be text");
	expect(await change(session, {})).toEqual([]);
});

test("A word of the dictionary is suggested for one close to it", async () => {
	const session = await createSession();
	await change(session, { add: "openwarely" });
	await session.run("text.type", { text: "Openwarly done" });
	const found = await session.run("review.spelling-suggestions", { paragraph: 1, offset: 2 });
	expect(found).toMatchObject({ suggestions: expect.arrayContaining(["Openwarely"]) });
});

test("Add to Dictionary goes on to the next error in the Spelling pane, and needs a misspelt word", async () => {
	const session = await misspelt();
	await session.run("text.place");
	expect(session.state().disabled).toContain("review.add-to-dictionary");
	await session.run("review.spelling");
	await session.run("review.add-to-dictionary");
	expect(session.state().selection.text).toBe("elefant");
	expect(flagged(session)).toEqual(["elefant"]);
});

test("Hidden errors stay hidden when the session reopens, and no other document hides its own", async () => {
	const { openware } = device();
	const session = await misspelt(openware);
	await session.run("review.hide-spelling");
	const later = await createSession(openware);
	expect(later.state().pressed).toContain("Hide Spelling Errors");
	expect(flagged(later)).toEqual([]);
	await later.run("file.new", { unsaved: "discard" });
	expect(later.state().pressed).not.toContain("Hide Spelling Errors");
});

test("Recheck Document flags what was ignored once and everywhere, unless the answer is no", async () => {
	const session = await misspelt();
	await session.run("review.spelling");
	await session.run("review.ignore-spelling");
	await session.run("review.ignore-all-spelling");
	await session.run("review.recheck-spelling", { confirm: false });
	expect(flagged(session)).toEqual([]);
	await session.run("review.recheck-spelling", { confirm: true });
	expect(flagged(session)).toEqual(["alfabet", "elefant"]);
});
