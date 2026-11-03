import type { Finding } from "./check/types.ts";

function location(finding: Finding): string {
	return finding.line === undefined ? finding.file : `${finding.file}:${finding.line}`;
}

/** Human-readable findings: one block per finding, then a summary line. `passed` is shown when there are none. */
export function formatFindings(findings: Finding[], passed: string): string {
	if (findings.length === 0) return passed;
	const blocks = findings.map(
		(finding) => `${location(finding)}  [${finding.rule}]\n  ${finding.message}`,
	);
	const files = new Set(findings.map((finding) => finding.file)).size;
	const problems = findings.length === 1 ? "1 problem" : `${findings.length} problems`;
	return `${blocks.join("\n\n")}\n\n${problems} in ${files} ${files === 1 ? "file" : "files"}.`;
}
