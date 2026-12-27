import { createMemo, Show } from "solid-js";
import { getRound, type LedgerRecord, type RoundDetail } from "../api.ts";
import { formatDuration, formatNumber, formatUtc, numeric, shortCommit, text } from "../format.ts";
import { createPolled } from "../polled.ts";
import { href } from "../router.ts";
import { settings } from "../settings.ts";
import { Hotkey } from "../ui/hotkey.tsx";
import { Keyed } from "../ui/keyed.tsx";
import { LedgerTable } from "../ui/ledger-table.tsx";
import { Loaded, Section, Updated } from "../ui/loaded.tsx";

const bySeq = (record: LedgerRecord) => record.seq;

function Results(props: { round: RoundDetail }) {
	const submissions = createMemo(() =>
		props.round.ledger.filter((record) => record.kind === "submission"),
	);
	const merges = createMemo(() => props.round.ledger.filter((record) => record.kind === "merge"));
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
								<Keyed each={submissions()} key={bySeq}>
									{(record) => (
										<tr>
											<td>{text(record().body.project)}</td>
											<td>
												<Hotkey hotkey={text(record().body.hotkey)} />
											</td>
											<td>{text(record().body.status)}</td>
											<td>{formatNumber(numeric(record().body.value), 2)}</td>
											<td>{formatNumber(numeric(record().body.submission_score))}</td>
											<td>{formatNumber(numeric(record().body.similarity))}</td>
											<td>{text(record().body.code) || "-"}</td>
										</tr>
									)}
								</Keyed>
							</tbody>
						</table>
					</div>
				</Show>
			</Section>
			<Section id="merges" title="Merges">
				<Show when={merges().length > 0} fallback={<p>Nothing merged in this round.</p>}>
					<ul>
						<Keyed each={merges()} key={bySeq}>
							{(record) => (
								<li>
									{text(record().body.project)}: submission{" "}
									<code>{text(record().body.submission_id)}</code> by{" "}
									<Hotkey hotkey={text(record().body.hotkey)} />, commit{" "}
									<code>{shortCommit(text(record().body.commit))}</code>
								</li>
							)}
						</Keyed>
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
		// A finalized round gains a record only when the owner pauses, bans or reverts while it is
		// still the newest round. That is rare enough to leave to the Refresh button.
		{ key: () => props.number, settled: (loaded) => loaded.status === "finalized" },
	);
	return (
		<>
			<div class="intro">
				<a href={href("rounds")}>All rounds</a>
				<h1>Round {props.number}</h1>
			</div>
			<Loaded polled={round}>
				{(loaded) => (
					<>
						<dl class="facts">
							<dt>Status</dt>
							<dd>
								<span class={`badge badge--round-${loaded().status}`}>{loaded().status}</span>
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
			<Updated polled={round} />
		</>
	);
}
