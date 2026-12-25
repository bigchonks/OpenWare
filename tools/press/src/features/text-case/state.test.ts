import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "The quick fox" });
});

function texts(): string[] {
	return session
		.state()
		.body.flatMap((block) =>
			block.kind === "paragraph" ? [block.runs.map((run) => run.text).join("")] : [],
		);
}

it("goes through the cases while changes are tracked, reading only the text that stays", async () => {
	await session.run("tracking.track-changes", { on: true });
	await session.run("text.select", { paragraph: 1, start: 4, end: 9 });
	await session.run("text.cycle-case");
	expect(texts()).toEqual(["The quickQuick fox"]);
	await session.run("text.cycle-case");
	expect(texts()).toEqual(["The quickQUICK fox"]);
	await session.run("tracking.accept-all");
	expect(texts()).toEqual(["The QUICK fox"]);
});

it("changes paragraphs as one step, and repeats on what is selected then", async () => {
	await session.run("text.type", { text: "\nlazy dog" });
	await session.run("select.all");
	await session.run("text.change-case", { case: "upper" });
	expect(texts()).toEqual(["THE QUICK FOX", "LAZY DOG"]);
	await session.run("edit.undo");
	expect(texts()).toEqual(["The quick fox", "lazy dog"]);
});

it("answers a case it does not have with a problem", async () => {
	await expect(session.run("text.change-case", { case: "title" })).rejects.toThrow("case");
	expect(texts()).toEqual(["The quick fox"]);
});
