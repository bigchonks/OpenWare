import type { LedgerRecord } from "./api.ts";
import { formatNumber, shortCommit } from "./format.ts";

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const short = (value: unknown): string => text(value).slice(0, 12);
const count = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

/** One line describing a ledger record, from its kind and body. */
export function describeRecord(record: LedgerRecord): string {
	const body = record.body;
	switch (record.kind) {
		case "submission": {
			const who = `${text(body.project)} by ${short(body.hotkey)}`;
			if (body.status === "invalid") return `Invalid submission, ${who}: ${text(body.code)}`;
			const score = typeof body.submission_score === "number" ? body.submission_score : 0;
			return `Submission ${short(body.submission_id)}, ${who}: ${text(body.status)}, score ${formatNumber(score)}`;
		}
		case "merge":
			return `Merged ${short(body.submission_id)} into ${text(body.project)} as ${shortCommit(text(body.commit))}, ${count(body.criteria)} criteria and ${count(body.bugs)} bugs`;
		case "round":
			return `Round finalized, ${Object.keys((body.merged as object | undefined) ?? {}).length} merges`;
		case "control":
			return `Owner control ${text(body.action)} ${text(body.target)}: ${text(body.reason)}`;
	}
}
