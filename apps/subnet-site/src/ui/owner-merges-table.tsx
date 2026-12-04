import { For, Show } from "solid-js";
import type { OwnerMerge } from "../api.ts";
import { formatUtc, shortCommit } from "../format.ts";
import { Keyed } from "./keyed.tsx";

const CHANGES: [keyof OwnerMerge, string][] = [
	["criteria", "Criteria met"],
	["bugs", "Bugs fixed"],
	["reopened_criteria", "Criteria open again"],
	["reopened_bugs", "Bugs open again"],
];

/** What an owner merge came to: why it was refused, or what main meets and no longer meets. */
export function ownerMergeOutcome(merge: OwnerMerge): string[] {
	if (merge.status === "refused") return [merge.message];
	if (merge.status !== "merged") return [];
	if (!merge.recorded)
		return [merge.message || "Waiting for what main's validation tests say of it."];
	const lines = CHANGES.flatMap(([key, label]) => {
		const items = merge[key] as string[];
		return items.length > 0 ? [`${label}: ${items.join(", ")}`] : [];
	});
	return lines.length > 0 ? lines : ["No criterion or bug changed."];
}

export function OwnerMergesTable(props: { merges: OwnerMerge[] }) {
	return (
		<Show when={props.merges.length > 0} fallback={<p>No owner merges yet.</p>}>
			<p>
				Changes sent with <code>miner merge</code>. They reach main without a round, a validator or
				a winner check, and earn no score.
			</p>
			<div class="table-scroll">
				<table>
					<caption>Owner merges, newest first</caption>
					<thead>
						<tr>
							<th scope="col">Status</th>
							<th scope="col">Project</th>
							<th scope="col">Commit</th>
							<th scope="col">Reason</th>
							<th scope="col">Outcome</th>
							<th scope="col">Sent</th>
						</tr>
					</thead>
					<tbody>
						<Keyed each={props.merges} key={(merge) => merge.id}>
							{(merge) => (
								<tr>
									<td>
										<span class={`badge badge--owner-merge-${merge().status}`}>
											{merge().status}
										</span>
									</td>
									<td>{merge().project}</td>
									<td>
										<code>{shortCommit(merge().commit)}</code>
									</td>
									<td>{merge().reason}</td>
									<td>
										<ul class="plain-list">
											<For each={ownerMergeOutcome(merge())}>{(line) => <li>{line}</li>}</For>
										</ul>
									</td>
									<td>{formatUtc(merge().created_at)}</td>
								</tr>
							)}
						</Keyed>
					</tbody>
				</table>
			</div>
		</Show>
	);
}
