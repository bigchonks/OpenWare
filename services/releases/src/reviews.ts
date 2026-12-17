import { COMMIT } from "@openware/platform/release";

export const VERDICTS = ["passed", "held"] as const;
export const SEVERITIES = ["none", "low", "medium", "high", "critical"] as const;
const FINDING_SEVERITIES = ["low", "medium", "high", "critical"] as const;
const MAX_FINDINGS = 100;
const MAX_FILE = 300;
const MAX_SUMMARY = 500;
const MAX_MODEL = 200;
const MAX_NOTE = 500;

export interface Finding {
	severity: (typeof FINDING_SEVERITIES)[number];
	file: string;
	summary: string;
}

/**
 * The security review of one tool's staging build, posted by the owner's coordinator. A scheduled
 * promotion takes a tool's new build only once its review has passed.
 */
export interface Review {
	tool: string;
	build: string;
	verdict: (typeof VERDICTS)[number];
	severity: (typeof SEVERITIES)[number];
	findings: Finding[];
	/** The commit the staging build was made from. */
	commit: string;
	/** The commit of the build production serves, or null when production does not have the tool. */
	from_commit: string | null;
	model: string;
	note: string;
	reviewed_at: string;
}

const oneOf = (values: readonly string[], value: unknown): boolean =>
	typeof value === "string" && values.includes(value);

/** Text of at most `max` characters, counted as code points. */
const isText = (value: unknown, max: number): value is string =>
	typeof value === "string" && (value.length <= max || [...value].length <= max);

const textProblem = (name: string, value: unknown, max: number): string | null =>
	isText(value, max) ? null : `${name} must be text of at most ${max} characters`;

function findingProblem(value: unknown, number: number): string | null {
	if (typeof value !== "object" || value === null) return `finding ${number} must be an object`;
	const finding = value as Record<string, unknown>;
	if (!oneOf(FINDING_SEVERITIES, finding.severity))
		return `finding ${number}: severity must be one of ${FINDING_SEVERITIES.join(", ")}`;
	return (
		textProblem(`finding ${number}: file`, finding.file, MAX_FILE) ??
		textProblem(`finding ${number}: summary`, finding.summary, MAX_SUMMARY)
	);
}

const isCommit = (value: unknown): boolean => typeof value === "string" && COMMIT.test(value);

/** Returns the problem with a posted review, or null when it can be stored. */
export function reviewProblem(body: Record<string, unknown>): string | null {
	if (!oneOf(VERDICTS, body.verdict)) return `verdict must be one of ${VERDICTS.join(", ")}`;
	if (!oneOf(SEVERITIES, body.severity)) return `severity must be one of ${SEVERITIES.join(", ")}`;
	const { findings } = body;
	if (!Array.isArray(findings) || findings.length > MAX_FINDINGS)
		return `findings must be a list of at most ${MAX_FINDINGS}`;
	for (const [index, finding] of findings.entries()) {
		const problem = findingProblem(finding, index + 1);
		if (problem !== null) return problem;
	}
	if (!isCommit(body.commit)) return "commit must be a full commit hash";
	if (body.from_commit !== null && !isCommit(body.from_commit))
		return "from_commit must be a full commit hash or null";
	return textProblem("model", body.model, MAX_MODEL) ?? textProblem("note", body.note, MAX_NOTE);
}

/** The review to store from a body `reviewProblem` accepted, with only the fields a review has. */
export function reviewFrom(
	tool: string,
	build: string,
	body: Record<string, unknown>,
	now: Date,
): Review {
	const posted = body as unknown as Omit<Review, "tool" | "build" | "reviewed_at">;
	return {
		tool,
		build,
		verdict: posted.verdict,
		severity: posted.severity,
		findings: posted.findings.map(({ severity, file, summary }) => ({ severity, file, summary })),
		commit: posted.commit,
		from_commit: posted.from_commit,
		model: posted.model,
		note: posted.note,
		reviewed_at: now.toISOString(),
	};
}
