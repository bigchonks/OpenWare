import { expect, test } from "vitest";
import { createSession } from "../headless.ts";

test("A presentation reads as its slides, with the objects that commands name", async () => {
	const session = createSession();
	await session.run("file.new");
	await session.run("text.edit", { object: session.state().slides[0]?.objects[0]?.name });
	await session.run("text.type", { text: "Snakes" });
	await session.run("slide.new");
	const { about, parts } = session.read?.() ?? { about: "", parts: [] };
	console.log(about, JSON.stringify(parts, null, 1));
	expect(parts).toHaveLength(2);
});
