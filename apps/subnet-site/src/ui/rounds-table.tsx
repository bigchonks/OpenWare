import { Show } from "solid-js";
import type { RoundSummary } from "../api.ts";
import { formatCounts, formatDuration, formatUtc, shortCommit } from "../format.ts";
import { href } from "../router.ts";
import { Keyed } from "./keyed.tsx";

/** Main when the round was evaluated and, when a merge moved it, after the round. */
function MainChange(props: { before: string | null; after: string | null }) {
	return (
		<>
			<code>{shortCommit(props.before)}</code>
			<Show when={props.after !== null && props.after !== props.before}>
				{" "}
				to <code>{shortCommit(props.after)}</code>
			</Show>
		</>
	);
}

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
			<td>
				{formatDuration(props.round.length_seconds)}
				{props.round.late ? " (extended)" : ""}
			</td>
			<td>
				<MainChange before={props.round.main_commit} after={props.round.main_commit_after} />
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
							<th scope="col">Main</th>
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
