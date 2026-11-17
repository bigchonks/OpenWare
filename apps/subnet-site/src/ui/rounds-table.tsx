import { Show } from "solid-js";
import type { RoundSummary } from "../api.ts";
import { formatCounts, formatDuration, formatUtc, shortCommit } from "../format.ts";
import { href } from "../router.ts";
import { Keyed } from "./keyed.tsx";

function RoundRow(props: { round: RoundSummary }) {
	return (
		<tr>
			<th scope="row">
				<a href={href(`rounds/${props.round.number}`)}>{props.round.number}</a>
			</th>
			<td>
				<span class={`badge badge--round-${props.round.status}`}>{props.round.status}</span>
			</td>
			<td>{formatUtc(props.round.opens_at)}</td>
			<td>{formatUtc(props.round.closes_at)}</td>
			<td>{formatDuration(props.round.length_seconds)}</td>
			<td>{props.round.late ? "Yes" : "No"}</td>
			<td>
				<code>{shortCommit(props.round.main_commit)}</code>
			</td>
			<td>
				<code>{shortCommit(props.round.main_commit_after)}</code>
			</td>
			<td>{props.round.validators}</td>
			<td>{formatCounts(props.round.submissions)}</td>
		</tr>
	);
}

export function RoundsTable(props: { rounds: RoundSummary[] }) {
	return (
		<Show when={props.rounds.length > 0} fallback={<p>No rounds yet.</p>}>
			<div class="table-scroll">
				<table>
					<caption>Recent rounds, newest first</caption>
					<thead>
						<tr>
							<th scope="col">Round</th>
							<th scope="col">Status</th>
							<th scope="col">Opens</th>
							<th scope="col">Closes</th>
							<th scope="col">Length</th>
							<th scope="col">Late</th>
							<th scope="col">Main before</th>
							<th scope="col">Main after</th>
							<th scope="col">Validators</th>
							<th scope="col">Submissions</th>
						</tr>
					</thead>
					<tbody>
						<Keyed each={props.rounds} key={(round) => round.number}>
							{(round) => <RoundRow round={round()} />}
						</Keyed>
					</tbody>
				</table>
			</div>
		</Show>
	);
}
