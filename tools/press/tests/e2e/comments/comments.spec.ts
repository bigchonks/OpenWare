import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const thread = (tool: FrameLocator) =>
	tool.getByRole("group", { name: "Comment thread by Guest", exact: true });
const box = (tool: FrameLocator) => tool.getByRole("textbox", { name: "New comment text" });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

/** Types a sentence and comments on its last word with the keyboard. */
async function comment(page: Page, tool: FrameLocator, text: string): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("The quick fox");
	await page.keyboard.press("Control+Alt+M");
	await expect(box(tool)).toBeFocused();
	await page.keyboard.type(text);
	await page.keyboard.press("Control+Enter");
	await expect(thread(tool)).toContainText(text);
	await expect(pages(tool)).toBeFocused();
}

async function openComments(tool: FrameLocator): Promise<void> {
	await button(tool, "Review").click();
	await item(tool, "Comments").click();
}

test("posts a comment from the keyboard and leaves the document's text as it was", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await comment(page, tool, "Check this");
	await expect(box(tool)).toHaveCount(0);
	await expect(pages(tool).getByText("The quick fox", { exact: true })).toBeVisible();
	await expectAccessible(page);

	await page.keyboard.press("Control+Alt+M");
	await expect(button(tool, "Post comment")).toBeDisabled();
	await page.keyboard.type("Not this");
	await expect(button(tool, "Post comment")).toBeEnabled();
	await expectAccessible(page);
	await page.keyboard.press("Escape");
	await expect(box(tool)).toHaveCount(0);
	await expect(thread(tool)).toHaveCount(1);
	await expect(pages(tool)).toBeFocused();
});

test("replies to a thread, edits it, resolves it and reopens it on its card", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await comment(page, tool, "Check this");
	const card = thread(tool);
	const reply = card.getByRole("textbox", { name: "Reply" });
	await reply.click();
	await page.keyboard.type("Done");
	await button(tool, "Post reply").click();
	await expect(card).toContainText("Done");
	await expect(reply).toHaveValue("");

	const more = card.getByRole("button", { name: "More thread actions" });
	await more.last().click();
	await item(tool, "Edit comment").click();
	const field = card.getByRole("textbox", { name: "Comment text" });
	await expect(field).toHaveValue("Done");
	await field.fill("Done now");
	await page.keyboard.press("Control+Enter");
	await expect(card).toContainText("Done now");
	await more.last().click();
	await item(tool, "Delete comment").click();
	await expect(card).not.toContainText("Done now");

	await more.click();
	await expectAccessible(page);
	await item(tool, "Resolve thread").click();
	await expect(card).toContainText("Resolved");
	await expect(reply).toHaveCount(0);
	await more.click();
	await item(tool, "Reopen").click();
	await expect(reply).toBeVisible();
	await more.click();
	await item(tool, "Delete thread").click();
	await expect(card).toHaveCount(0);
});

test("puts the cursor in a comment's text, where typing and Bold work", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await comment(page, tool, "Check");
	const text = thread(tool).getByText("Check", { exact: true });
	const { width, height } = (await text.boundingBox()) ?? { width: 0, height: 0 };
	await text.click({ position: { x: width - 1, y: height / 2 } });
	await page.keyboard.type(" it");
	await expect(thread(tool)).toContainText("Check it");
	await thread(tool)
		.getByText("it")
		.dblclick({ position: { x: 4, y: height / 2 } });
	await page.keyboard.press("Control+B");
	await expect(thread(tool).locator("[style*='bold']")).toHaveCount(1);
	await expect(pages(tool).getByText("The quick fox", { exact: true })).toBeVisible();
});

test("shows the comments in the pane, as markers and beside the page again", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await comment(page, tool, "Check this");
	const choose = async (name: string) => {
		await openComments(tool);
		await item(tool, "Show Comments").click();
		const choice = tool.getByRole("menuitemradio", { name, exact: true });
		await expect(choice).toBeVisible();
		await choice.click();
	};
	const pane = tool.getByRole("region", { name: "Comments", exact: true });
	await choose("List");
	await expect(pane).toContainText("Check this");
	await expect(pane).toContainText("fox");
	await expect(thread(tool)).toHaveCount(1);
	await expectAccessible(page);
	await choose("List");
	await expect(pane).toHaveCount(0);
	await expect(thread(tool)).toHaveCount(0);

	const marker = button(tool, "Comment thread by Guest");
	await expect(marker).toBeVisible();
	await expectAccessible(page);
	await marker.click();
	await expect(pane).toBeVisible();
	await choose("Contextual");
	await expect(pane).toHaveCount(0);
	await expect(thread(tool)).toBeVisible();
});

test("runs the commands of the Review menu and of a right-click on commented text", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await comment(page, tool, "Check this");
	await openComments(tool);
	const resolve = tool.getByRole("menuitemcheckbox", { name: "Resolve Comment", exact: true });
	await expect(resolve).toHaveAttribute("aria-checked", "false");
	await resolve.click();
	await expect(thread(tool)).toContainText("Resolved");

	const word = pages(tool).getByText("The quick fox", { exact: true });
	const { width, height } = (await word.boundingBox()) ?? { width: 0, height: 0 };
	const position = { x: width - 6, y: height / 2 };
	await word.click({ button: "right", position });
	await expect(item(tool, "New Comment")).toBeVisible();
	await expect(item(tool, "Reply To Comment")).toBeDisabled();
	await tool.getByRole("menuitemcheckbox", { name: "Mark Comment Done" }).click();
	await expect(thread(tool)).not.toContainText("Resolved");
	await word.click({ button: "right", position });
	await item(tool, "Reply To Comment").click();
	await expect(thread(tool).getByRole("textbox", { name: "Reply" })).toBeFocused();
	await word.click({ button: "right", position });
	await item(tool, "Edit Comment").click();
	await expect(thread(tool).getByRole("textbox", { name: "Comment text" })).toBeFocused();
	await page.keyboard.press("Escape");

	await openComments(tool);
	await item(tool, "Delete").click();
	await item(tool, "Delete All Comments in Document").click();
	await expect(thread(tool)).toHaveCount(0);
	await page.keyboard.press("Control+Z");
	await expect(thread(tool)).toContainText("Check this");
	await page.keyboard.press("Control+Home");
	await openComments(tool);
	await item(tool, "Next Comment").click();
	await page.keyboard.press("Alt+F12");
	await openComments(tool);
	await item(tool, "Delete").click();
	await item(tool, "Delete Comment").click();
	await expect(thread(tool)).toHaveCount(0);
});
