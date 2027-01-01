import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const TOGGLE = "text.toggle-character-code";

let session: Awaited<ReturnType<typeof createSession>>;

const text = () =>
	session
		.state()
		.body.map((block) =>
			block.kind === "paragraph" ? block.runs.map((run) => run.text).join("") : "",
		);

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "dog. 20AC" });
});

test("Alt+X turns a code into its character and back, and can be undone", async () => {
	await session.run(TOGGLE);
	expect(text()).toEqual(["dog. €"]);
	await session.run(TOGGLE);
	expect(text()).toEqual(["dog. 20AC"]);
	await session.run("edit.undo");
	expect(text()).toEqual(["dog. €"]);
});

test("Alt+X turns only the selected character into its code", async () => {
	await session.run("text.select", { paragraph: 1, start: 0, end: 1 });
	await session.run(TOGGLE);
	expect(text()).toEqual(["0064og. 20AC"]);
});

test("Alt+X changes nothing at a text's start", async () => {
	await session.run("text.select", { paragraph: 1, start: 0, end: 0 });
	await session.run(TOGGLE);
	expect(text()).toEqual(["dog. 20AC"]);
	expect(session.state().undo[0]).not.toBe("Character Code");
});
