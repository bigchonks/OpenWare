import { getLedger, getLedgerHead, type LedgerRecord } from "./api.ts";
import type { Connection } from "./errors.ts";
import { formatNumber, numeric, shortCommit, shortId, text } from "./format.ts";

const count = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

/** One line describing a ledger record, from its kind and body. */
export function describeRecord(record: LedgerRecord): string {
	const body = record.body;
	switch (record.kind) {
		case "submission": {
			const who = `${text(body.project)} by ${shortId(body.hotkey)}`;
			if (body.status === "invalid") return `Invalid submission, ${who}: ${text(body.code)}`;
			return `Submission ${shortId(body.submission_id)}, ${who}: ${text(body.status)}, score ${formatNumber(numeric(body.submission_score))}`;
		}
		case "merge":
			return `Merged ${shortId(body.submission_id)} into ${text(body.project)} as ${shortCommit(text(body.commit))}, ${count(body.criteria)} criteria and ${count(body.bugs)} bugs`;
		case "round":
			return `Round finalized, ${Object.keys((body.merged as object | undefined) ?? {}).length} merges`;
		case "control":
			if (body.action === "owner_merge")
				return `Owner merge into ${text(body.target)} as ${shortCommit(text(body.commit))}, ${count(body.criteria)} criteria and ${count(body.bugs)} bugs: ${text(body.reason)}`;
			if (body.action === "count")
				return `Owner's count of ${text(body.target)}, ${count(body.criteria)} criteria and ${count(body.bugs)} bugs: ${text(body.reason)}`;
			return `Owner control ${text(body.action)} ${text(body.target)}: ${text(body.reason)}`;
	}
}

const LEDGER_PAGE_SIZE = 50;

export interface LedgerPage {
	/** Which page this is: 0 for the newest, counting up towards the oldest. */
	back: number;
	/** The newest record's sequence number when the page was read; -1 for an empty ledger. */
	head: number;
	/** Newest first. */
	records: LedgerRecord[];
}

/** True when page `back` reaches the ledger's first record. */
export function isOldestPage(head: number, back: number): boolean {
	return LEDGER_PAGE_SIZE * (back + 1) > head;
}

/**
 * Loads ledger pages; `back` counts pages before the newest, which is page 0. Records are never
 * rewritten, so while the head has not moved the page read last is returned again, itself, without
 * asking for its records.
 */
export function createLedgerPages(): (connection: Connection, back: number) => Promise<LedgerPage> {
	let last: { baseUrl: string; page: LedgerPage } | null = null;
	return async (connection, back) => {
		const { seq } = await getLedgerHead(connection);
		if (
			last !== null &&
			last.baseUrl === connection.baseUrl &&
			last.page.back === back &&
			last.page.head === seq
		)
			return last.page;
		const after = Math.max(-1, seq - LEDGER_PAGE_SIZE * (back + 1));
		const limit = Math.min(LEDGER_PAGE_SIZE, seq - after - LEDGER_PAGE_SIZE * back);
		const records = limit > 0 ? await getLedger(connection, after, limit) : [];
		const page = { back, head: seq, records: [...records].reverse() };
		last = { baseUrl: connection.baseUrl, page };
		return page;
	};
}
