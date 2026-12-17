import { createMemo, For, Show } from "solid-js";
import type { Audit } from "../api.ts";
import { formatUtc, shortCommit } from "../format.ts";
import { Keyed } from "./keyed.tsx";

const SEVERITY_ORDER = ["critical", "high", "medium", "low", "none"];

/** Most severe first, then newest; failed reviews sit with the most severe, as they need a look. */
export function sortAudits(audits: Audit[]): Audit[] {
	const rank = (audit: Audit) =>
		audit.status === "error" ? -1 : SEVERITY_ORDER.indexOf(audit.severity);
	return [...audits].sort((a, b) => rank(a) - rank(b) || b.created_at.localeCompare(a.created_at));
}

function Findings(props: { audit: Audit }) {
	return (
		<Show
			when={props.audit.status === "done"}
			fallback={<p>The review failed: {props.audit.message}</p>}
		>
			<Show when={props.audit.findings.length > 0} fallback={<p>No findings.</p>}>
				<ul class="plain-list">
					<For each={props.audit.findings}>
						{(finding) => (
							<li>
								<strong>{finding.severity}</strong> <code>{finding.file}</code>: {finding.summary}
							</li>
						)}
					</For>
				</ul>
			</Show>
		</Show>
	);
}

export function AuditsTable(props: { audits: Audit[] }) {
	const sorted = createMemo(() => sortAudits(props.audits));
	return (
		<Show when={props.audits.length > 0} fallback={<p>No round winner has been reviewed yet.</p>}>
			<p>
				The AI model reviews each round winner's change against <code>product/audit-rubric.md</code>{" "}
				as the last step of the winner check. A high or critical finding fails the check: the change
				is not merged and the miner loses the penalty for a high issue. Medium and low findings
				block nothing.
			</p>
			<div class="table-scroll">
				<table>
					<caption>Security reviews, most severe first</caption>
					<thead>
						<tr>
							<th scope="col">Severity</th>
							<th scope="col">Winner</th>
							<th scope="col">Findings</th>
							<th scope="col">Reviewed</th>
						</tr>
					</thead>
					<tbody>
						<Keyed each={sorted()} key={(audit) => audit.submission_id}>
							{(audit) => (
								<tr>
									<td>
										<span
											class={`badge badge--severity-${audit().status === "error" ? "error" : audit().severity}`}
										>
											{audit().status === "error" ? "failed" : audit().severity}
										</span>
									</td>
									<td>
										{audit().project}, round {audit().round}
										<div>{audit().merged ? "Merged" : "Not merged"}</div>
										<div>
											<code>{shortCommit(audit().commit)}</code>
										</div>
									</td>
									<td>
										<Findings audit={audit()} />
									</td>
									<td>{formatUtc(audit().created_at)}</td>
								</tr>
							)}
						</Keyed>
					</tbody>
				</table>
			</div>
		</Show>
	);
}
