import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "One\nTwo" });
});

function indents() {
	return session
		.state()
		.body.flatMap((block) => (block.kind === "paragraph" ? [block.indent] : []));
}

const drag = (marker: unknown, position: unknown) =>
	session.run("paragraph.drag-indent", { marker, position });

test("Each selected paragraph goes to its own next stop, as one step to undo", async () => {
	await drag("left", 50);
	await session.run("select.all");
	const before = session.state().undo.length;
	await session.run("paragraph.increase-indent");
	expect(indents()).toMatchObject([{ left: 36 }, { left: 72 }]);
	expect(session.state().undo).toHaveLength(before + 1);
	expect(session.state().undo[0]).toBe("Increase Indent");
	await session.run("edit.undo");
	expect(indents()).toMatchObject([{ left: 0 }, { left: 50 }]);
});

test("Hanging Indent keeps the first line in place, and Reduce Hanging Indent stops level with it", async () => {
	await drag("first-line", 20);
	await session.run("paragraph.hanging-indent");
	expect(indents()[1]).toEqual({ left: 36, right: 0, firstLine: -16 });
	await session.run("paragraph.reduce-hanging-indent");
	expect(indents()[1]).toEqual({ left: 20, right: 0, firstLine: 0 });
});

test("A command that moves nothing is no step to undo", async () => {
	const { undo } = session.state();
	await session.run("paragraph.decrease-indent");
	await session.run("paragraph.reduce-hanging-indent");
	await drag("right", 0);
	expect(session.state().undo).toEqual(undo);
});

test("An indent in the margin stays there when it is decreased", async () => {
	await drag("left", -20);
	await session.run("paragraph.decrease-indent");
	expect(indents()[1]).toMatchObject({ left: -20 });
	await session.run("paragraph.increase-indent");
	expect(indents()[1]).toMatchObject({ left: 0 });
});

test("Tab moves the first line in, then the whole paragraph with it", async () => {
	await session.run("text.place", { paragraph: 1, offset: 0 });
	await session.run("text.type", { text: "\t" });
	await session.run("text.type", { text: "\t" });
	expect(indents()[0]).toEqual({ left: 36, right: 0, firstLine: 36 });
});

test("The furthest indents are laid out and go no further", async () => {
	await drag("left", 1584);
	await drag("right", 1584);
	await session.run("paragraph.increase-indent");
	expect(indents()[1]).toMatchObject({ left: 1584, right: 1584 });
});

test("A marker or position there is none of is a problem and changes nothing", async () => {
	const before = indents();
	for (const marker of [undefined, null, "", "top", 1, {}]) {
		await expect(drag(marker, 10)).rejects.toThrow(
			"marker must be one of first-line, hanging, left, right.",
		);
	}
	for (const position of [undefined, null, "10", 1e9, -1585, Number.NaN, [], {}]) {
		await expect(drag("left", position)).rejects.toThrow(
			"The indent must be between -1584 and 1584 pt.",
		);
	}
	expect(indents()).toEqual(before);
});
