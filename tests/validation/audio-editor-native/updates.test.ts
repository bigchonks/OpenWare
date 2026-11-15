import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { AudioAbout, AudioState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { type Released, updateSites } from "../../harness/updates.ts";
import { session } from "../../harness/validation.ts";
import type { Editor } from "../audio/support.ts";

const TOOL = "audio-editor-native";
const INSTALLED = "1.4.2";
const NEWER: Released = {
	version: "1.5.0",
	changes: [
		{ version: "1.5.0", added: ["Record on a timer"], fixed: ["Export keeps the project rate"] },
		{ version: "1.4.3", added: ["Label sounds"] },
		{ version: "1.4.2", added: ["Mix and render"] },
	],
};

/** The editor at version 1.4.2, with what each channel has released. */
async function editorWith(released: Parameters<typeof updateSites>[2]) {
	const sites = await updateSites(TOOL, INSTALLED, released);
	const tool: Editor = await session<AudioState>(sites.env);
	return { tool, sites };
}

/** Help > Check for Updates. */
async function check(tool: Editor) {
	await tool.run("help.check-for-updates");
	return tool.state().updates;
}

test("audio.updates.version", async () => {
	const { tool } = await editorWith({});
	const about = (await tool.run("help.about")) as AudioAbout;
	expect(about.version, "About").toBe(INSTALLED);
	expect(tool.state().updates.installed, "Software Update").toBe(INSTALLED);
	expect(tool.state().updates.status).toBe("unchecked");
	expect(tool.state().updates.channel, "the channel at first").toBe("stable");
});

test("audio.updates.current", async () => {
	const { tool } = await editorWith({ stable: { version: INSTALLED } });
	const updates = await check(tool);
	expect(updates.status).toBe("current");
	expect(updates.version).toBeNull();
	expect(tool.state().disabled, "Update and Restart is disabled").toContain("updates.install");
});

test("audio.updates.available", async () => {
	const { tool } = await editorWith({ stable: NEWER });
	const updates = await check(tool);
	expect(updates.status).toBe("available");
	expect(updates.version).toBe("1.5.0");
	expect(updates.installable).toBe(true);
	expect(updates.changes, "only the versions after this one, newest first").toEqual([
		{ version: "1.5.0", added: ["Record on a timer"], fixed: ["Export keeps the project rate"] },
		{ version: "1.4.3", added: ["Label sounds"], fixed: [] },
	]);
	expect(tool.state().disabled).not.toContain("updates.install");
});

test("audio.updates.channel", async () => {
	const { tool } = await editorWith({ stable: { version: INSTALLED }, preview: NEWER });
	expect((await check(tool)).status, "on Stable").toBe("current");
	await tool.run("updates.channel", { channel: "preview" });
	expect(tool.state().updates.channel).toBe("preview");
	const updates = await check(tool);
	expect(updates.status, "on Preview").toBe("available");
	expect(updates.version).toBe("1.5.0");
});

test("audio.updates.install", async () => {
	const { tool, sites } = await editorWith({ stable: NEWER });
	await check(tool);
	await tool.run("updates.install");
	const updates = tool.state().updates;
	expect(updates.status).toBe("installed");
	expect(updates.version).toBe("1.5.0");
	expect(
		readFileSync(sites.target).equals(Buffer.from(sites.binary("stable"))),
		"the new binary",
	).toBe(true);
});

test("audio.updates.refused", async () => {
	for (const fault of ["signature", "file"] as const) {
		const { tool, sites } = await editorWith({ stable: { ...NEWER, fault } });
		await check(tool);
		await expect(tool.run("updates.install"), `a wrong ${fault}`).rejects.toThrow();
		expect(tool.state().problem, "the alert").toBeTruthy();
		expect(tool.state().updates.status, "still offered, not installed").toBe("available");
		expect(existsSync(sites.target), "nothing is installed").toBe(false);
	}
});

test("audio.updates.unreachable", async () => {
	const { tool } = await editorWith({ stable: "unreachable" });
	await expect(tool.run("help.check-for-updates")).rejects.toThrow();
	expect(tool.state().problem, "the alert").toBeTruthy();
	expect(tool.state().updates.status).toBe("unchecked");
	expect(tool.state().updates.installed, "the editor keeps working").toBe(INSTALLED);
});
