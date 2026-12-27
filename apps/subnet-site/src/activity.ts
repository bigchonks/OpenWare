import type { LedgerRecord } from "./api.ts";
import { text } from "./format.ts";
import { featureName, featureOfCriterion } from "./names.ts";

export interface Activity {
	seq: number;
	round: number;
	app: string;
	/** The miner's hotkey; empty for a change the owner merged. */
	hotkey: string;
	features: { id: string; name: string }[];
	criteria: number;
	bugs: number;
}

const strings = (value: unknown): string[] =>
	Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];

/** The merges among `records`, in their order. */
export function mergeActivity(records: LedgerRecord[]): Activity[] {
	return records.flatMap((record) => {
		const { body } = record;
		const byOwner = record.kind === "control" && body.action === "owner_merge";
		if (record.kind !== "merge" && !byOwner) return [];
		const criteria = strings(body.criteria);
		const features = [...new Set(criteria.map(featureOfCriterion))];
		return [
			{
				seq: record.seq,
				round: record.round,
				app: text(byOwner ? body.target : body.project),
				hotkey: text(body.hotkey),
				features: features.map((id) => ({ id, name: featureName(id) })),
				criteria: criteria.length,
				bugs: strings(body.bugs).length,
			},
		];
	});
}
