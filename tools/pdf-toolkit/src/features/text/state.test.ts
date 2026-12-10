import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";

/** A file named `name` holding `text` as UTF-8. */
function fileOf(name: string, text: string) {
	return { name, bytes: new TextEncoder().encode(text) };
}

it("names a file that is not text and adds no page, then starts a document from a text file", async () => {
	const tool = createSession();
	const png = { name: "photo.png", bytes: Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0) };
	await expect(tool.run("file.add-text", { file: png })).rejects.toThrow(/photo\.png/);
	expect(tool.state().problem).toContain("photo.png");
	expect(tool.state().pages).toEqual([]);
	await tool.run("file.add-text", { file: fileOf("notes.txt", "Hello") });
	expect(tool.state().problem).toBeNull();
	const lines = Array.from({ length: 50 }, (_, index) => `Line ${index + 1}`).join("\n");
	await tool.run("file.add-text", { file: fileOf("long.txt", lines) });
	const names = ["notes.txt page 1", "long.txt page 1", "long.txt page 2"];
	expect(tool.state().pages.map((page) => page.name)).toEqual(names);
});
