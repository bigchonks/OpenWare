import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = ReturnType<typeof createSession>;

async function withUnsavedTrack(): Promise<Session> {
	const tool = createSession();
	await tool.run("tracks.add-mono");
	return tool;
}

test("Skip keeps the work for the next start, Discard drops it, and a new session has none", async () => {
	const tool = await withUnsavedTrack();
	await tool.run("app.restart", { crash: true });
	await tool.run("recovery.skip");
	expect(tool.state().recoverProjects).toBe(false);
	await tool.run("app.restart", { crash: true });
	expect(tool.state().recoverProjects).toBe(true);
	await tool.run("recovery.discard");
	await tool.run("app.restart", { crash: true });
	expect(tool.state().recoverProjects).toBe(false);
	await withUnsavedTrack();
	expect(createSession().state().recoverProjects).toBe(false);
});
