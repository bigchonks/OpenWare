import { expect, expectAccessible, type FilePayload, fixtureFile, test } from "@openware/e2e";
import type { Download, FrameLocator, Page } from "@playwright/test";

const documentBox = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });

async function openFile(page: Page, tool: FrameLocator, file: FilePayload): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(file);
}

/** The text of a file that the browser downloaded. */
async function textOf(saved: Download): Promise<string> {
	const stream = await saved.createReadStream();
	stream.setEncoding("utf8");
	const parts: string[] = [];
	for await (const part of stream) parts.push(String(part));
	return parts.join("");
}

test("opens a Markdown file, changes it and saves it as one", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFile(page, tool, fixtureFile("press", "notes.md"));
	await expect(tool.getByText("notes.md", { exact: true })).toBeVisible();
	await expect(documentBox(tool)).toContainText("Some bold text.");
	await expect(documentBox(tool)).not.toContainText("*");
	await page.keyboard.type("New ");
	await expect(documentBox(tool)).toContainText("New Plan");

	const download = page.waitForEvent("download");
	await page.keyboard.press("ControlOrMeta+s");
	const saved = await download;
	expect(saved.suggestedFilename()).toBe("notes.md");
	const text = await textOf(saved);
	expect(text).toBe("# New Plan\n\nSome **bold** text.\n\n- One\n- Two\n");
});

test("saves a document as plain text from Save As", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFile(page, tool, fixtureFile("press", "report.docx"));
	await expect(documentBox(tool)).toContainText("Quarterly report");
	await page.keyboard.press("F12");
	const dialog = tool.getByRole("dialog", { name: "Save As" });
	const type = dialog.getByRole("combobox", { name: "Save as type" });
	await expect(type.getByRole("option", { name: "Markdown (*.md)" })).toBeAttached();
	await type.selectOption({ label: "Plain Text (*.txt)" });
	await expectAccessible(page);

	const download = page.waitForEvent("download");
	await dialog.getByRole("button", { name: "Save", exact: true }).click();
	const saved = await download;
	expect(saved.suggestedFilename()).toBe("report.txt");
	expect(await textOf(saved)).toContain("•\tNorth\r\n");
	await expect(tool.getByText("report.txt", { exact: true })).toBeVisible();
});
