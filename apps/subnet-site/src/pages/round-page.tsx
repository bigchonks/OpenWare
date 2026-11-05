import { For, Show } from "solid-js";
import { getRound, type LedgerRecord, type RoundDetail } from "../api.ts";
import { formatDuration, formatNumber, formatUtc, shortCommit } from "../format.ts";
import { createPolled } from "../polled.ts";
import { href } from "../router.ts";
import { settings } from "../settings.ts";
import { LedgerTable } from "../ui/ledger-table.tsx";
import { Loaded, Section, Updated } from "../ui/loaded.tsx";

const field = (record: LedgerRecord, name: string): string => {
	const value = record.body[name];
	return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
};

function Results(props: { round: RoundDetail }) {
	const submissions = () => props.round.ledger.filter((record) => record.kind === "submission");
	const merges = () => props.round.ledger.filter((record) => record.kind === "merge");
	return (
		<>
			<Section id="results" title="Submissions">
				<Show when={submissions().length > 0} fallback={<p>No submissions recorded yet.</p>}>
					<div class="table-scroll">
						<table>
							<caption>Consensus result for each submission</caption>
							<thead>
								<tr>
									<th scope="col">Project</th>
									<th scope="col">Hotkey</th>
									<th scope="col">Status</th>
									<th scope="col">Value</th>
									<th scope="col">Score</th>
									<th scope="col">Similarity</th>
									<th scope="col">Code</th>
								</tr>
							</thead>
							<tbody>
								<For each={submissions()}>
									{(record) => (
										<tr>
											<td>{field(record, "project")}</td>
											<td>
												<code>{field(record, "hotkey").slice(0, 12)}</code>
											</td>
											<td>{field(record, "status")}</td>
											<td>{formatNumber(Number(record.body.value ?? 0), 2)}</td>
											<td>{formatNumber(Number(record.body.submission_score ?? 0))}</td>
											<td>{formatNumber(Number(record.body.similarity ?? 0))}</td>
											<td>{field(record, "code") || "-"}</td>
										</tr>
									)}
								</For>
							</tbody>
						</table>
					</div>
				</Show>
			</Section>
			<Section id="merges" title="Merges">
				<Show when={merges().length > 0} fallback={<p>Nothing merged in this round.</p>}>
					<ul>
						<For each={merges()}>
							{(record) => (
								<li>
									{field(record, "project")}: submission{" "}
									<code>{field(record, "submission_id")}</code> by{" "}
									<code>{field(record, "hotkey").slice(0, 12)}</code>, commit{" "}
									<code>{shortCommit(field(record, "commit"))}</code>
								</li>
							)}
						</For>
					</ul>
				</Show>
			</Section>
		</>
	);
}

export function RoundPage(props: { number: number }) {
	const round = createPolled(
		settings.coordinator,
		(connection) => getRound(connection, props.number),
		() => props.number,
	);
	return (
		<>
			<h1>Round {props.number}</h1>
			<p>
				<a href={href("rounds")}>All rounds</a>
			</p>
			<Updated polled={round} />
			<Loaded polled={round}>
				{(loaded) => (
					<>
						<dl class="facts">
							<dt>Status</dt>
							<dd>
								<span class={`badge badge--${loaded().status}`}>{loaded().status}</span>
							</dd>
							<dt>Opened</dt>
							<dd>{formatUtc(loaded().opens_at)}</dd>
							<dt>Closed</dt>
							<dd>{formatUtc(loaded().closes_at)}</dd>
							<dt>Length</dt>
							<dd>
								{formatDuration(loaded().length_seconds)}
								{loaded().late ? " (extended)" : ""}
							</dd>
							<dt>Main before</dt>
							<dd>
								<code>{shortCommit(loaded().main_commit)}</code>
							</dd>
							<dt>Main after</dt>
							<dd>
								<code>{shortCommit(loaded().main_commit_after)}</code>
							</dd>
							<dt>Validators</dt>
							<dd>{loaded().validators.length}</dd>
						</dl>
						<Results round={loaded()} />
						<Section id="round-ledger" title="Ledger records">
							<LedgerTable
								records={loaded().ledger}
								caption={`Records for round ${props.number}`}
							/>
						</Section>
					</>
				)}
			</Loaded>
		</>
	);
}
