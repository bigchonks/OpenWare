import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type FrameLocator, type Page } from "@playwright/test";

export { expect };

export const SINK_ORIGIN = "http://evil.localhost:4175";

export interface ToolFixtures {
	/** Opens a tool in the shell and returns a locator for its frame. */
	openTool: (id: string) => Promise<FrameLocator>;
}

export async function openTool(page: Page, id: string): Promise<FrameLocator> {
	await page.goto(`/t/${id}`);
	const frame = page.frameLocator(`iframe[data-tool="${id}"]`);
	await frame.locator("body").waitFor();
	return frame;
}

export const test = base.extend<ToolFixtures>({
	openTool: async ({ page }, use) => {
		await use((id) => openTool(page, id));
	},
});

export interface FilePayload {
	name: string;
	mimeType: string;
	buffer: Buffer;
}

/** A file for Playwright's file chooser, built from text or bytes. */
export function testFile(
	name: string,
	content: string | number[],
	mimeType = "application/octet-stream",
): FilePayload {
	const buffer = typeof content === "string" ? Buffer.from(content) : Buffer.from(content);
	return { name, mimeType, buffer };
}

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Fails on serious or critical axe-core violations on the page, including tool frames. */
export async function expectAccessible(page: Page): Promise<void> {
	const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
	const blocking = results.violations.filter(
		(violation) => violation.impact === "serious" || violation.impact === "critical",
	);
	const summary = blocking.map(
		(violation) => `${violation.id}: ${violation.help} (${violation.nodes.length})`,
	);
	expect(summary, "accessibility violations").toEqual([]);
}
