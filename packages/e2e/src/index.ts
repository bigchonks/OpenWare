import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type FrameLocator, type Page } from "@playwright/test";
import { type SignedInUser, type SignInOptions, signIn } from "./accounts.ts";
import { auditAfterTest, WCAG_TAGS } from "./audit.ts";

import type { FilePayload } from "./fixtures.ts";
import { failsOnBase, QUICK_TIMEOUT_MS } from "./quick.ts";

export {
	addCloudFile,
	type CloudFileInfo,
	openFromDevice,
	type SignedInUser,
	type SignInOptions,
	signIn,
} from "./accounts.ts";
export { benchInputs, type FilePayload, fixtureFile } from "./fixtures.ts";
export { downloadSize, measure, recordSize } from "./measure.ts";
export { failsOnBase, QUICK_TIMEOUT_MS } from "./quick.ts";
export { expect };

export const SINK_ORIGIN = "http://evil.localhost:4175";

export interface ToolFixtures {
	/** Opens a tool in the shell and returns a locator for its frame. */
	openTool: (id: string) => Promise<FrameLocator>;
	/** Creates a new account and signs the page in to it. See `signIn`. */
	signIn: (options?: SignInOptions) => Promise<SignedInUser>;
}

export async function openTool(page: Page, id: string): Promise<FrameLocator> {
	await page.goto(`/t/${id}`);
	const frame = page.frameLocator(`iframe[data-tool="${id}"]`);
	await frame.locator("body").waitFor();
	if (failsOnBase()) {
		// The shell keeps the tool inert until its bridge connects, and tools render right after.
		await page.locator(".tool-page__viewport:not([inert])").waitFor({ timeout: 15_000 });
		page.setDefaultTimeout(QUICK_TIMEOUT_MS);
	}
	return frame;
}

export const test = base.extend<ToolFixtures & { audit: undefined }>({
	openTool: async ({ page }, use) => {
		await use((id) => openTool(page, id));
	},
	signIn: async ({ page }, use) => {
		await use((options) => signIn(page, options));
	},
	audit: [
		async ({ page }, use, testInfo) => {
			// Expected to fail, so Playwright keeps the worker and its browser for the next test
			// instead of starting new ones; the harness reads each test's actual result.
			if (failsOnBase()) testInfo.fail();
			await use(undefined);
			await auditAfterTest(page, testInfo);
		},
		{ auto: true },
	],
});

/** A file for Playwright's file chooser, built from text or bytes. */
export function testFile(
	name: string,
	content: string | number[],
	mimeType = "application/octet-stream",
): FilePayload {
	const buffer = typeof content === "string" ? Buffer.from(content) : Buffer.from(content);
	return { name, mimeType, buffer };
}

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
