import { appendFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Page, TestInfo } from "@playwright/test";

export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * When the harness sets OPENWARE_AXE_OUT, records serious and critical axe-core violations at the end
 * of every passing test, so the harness can compare them with the base commit.
 */
export async function auditAfterTest(page: Page, testInfo: TestInfo): Promise<void> {
	const out = process.env.OPENWARE_AXE_OUT;
	if (out === undefined || testInfo.status !== "passed" || page.isClosed()) return;
	const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
	const violations = results.violations
		.filter((violation) => violation.impact === "serious" || violation.impact === "critical")
		.map((violation) => ({
			id: violation.id,
			impact: violation.impact,
			targets: violation.nodes.map((node) => node.target.join(" ")),
		}));
	appendFileSync(out, `${JSON.stringify({ test: testInfo.titlePath.join(" > "), violations })}\n`);
}
