import { createMemo, createSignal, For, Show } from "solid-js";
import { type Merge, revertMerge } from "../api.ts";
import { formatNumber, shortCommit, signalLabel } from "../format.ts";
import { settings } from "../settings.ts";
import { ConfirmForm } from "./confirm-form.tsx";
import { ValueBar } from "./value-bar.tsx";

const COLUMNS = 10;

type Panel = "details" | "revert" | null;

function MergeDetails(props: { merge: Merge }) {
	return (
		<div class="merge-details">
			<table class="compact">
				<caption>Risk signals</caption>
				<thead>
					<tr>
						<th scope="col">Signal</th>
						<th scope="col">Value</th>
					</tr>
				</thead>
				<tbody>
					<For each={Object.entries(props.merge.signals)}>
						{([key, value]) => (
							<tr>
								<th scope="row">{signalLabel(key)}</th>
								<td>
									<ValueBar value={value} />
								</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
			<div>
				<h4>Files ({props.merge.files.length})</h4>
				<Show when={props.merge.files.length > 0} fallback={<p>No files recorded.</p>}>
					<ul class="file-list">
						<For each={props.merge.files}>{(file) => <li>{file}</li>}</For>
					</ul>
				</Show>
				<p>
					Submission <code>{props.merge.submission_id}</code>, hotkey{" "}
					<code>{props.merge.hotkey}</code>
				</p>
			</div>
		</div>
	);
}

function RevertPanel(props: { merge: Merge; onDone: () => void }) {
	const [commit, setCommit] = createSignal<string | null>(null);
	const run = async (reason: string) => {
		const result = await revertMerge(settings.coordinator(), props.merge.submission_id, reason);
		setCommit(result.commit);
		return `Reverted in commit ${shortCommit(result.commit)}.`;
	};
	return (
		<Show
			when={props.merge.status === "merged"}
			fallback={
				<p role="status">
					This merge is reverted.
					{commit() === null ? "" : ` Revert commit ${shortCommit(commit())}.`}
				</p>
			}
		>
			<ConfirmForm
				id={`revert-${props.merge.submission_id}`}
				reviewLabel="Review revert"
				confirmLabel="Revert merge"
				summary={() =>
					`Revert submission ${props.merge.submission_id} in ${props.merge.project}, round ${props.merge.round}.`
				}
				run={run}
				onDone={props.onDone}
				connection={settings.coordinator}
			/>
		</Show>
	);
}

interface MergeRowProps {
	rank: number;
	merge: Merge;
	panel: Panel;
	toggle: (panel: Panel) => void;
	onDone: () => void;
}

function MergeRow(props: MergeRowProps) {
	const panelId = () => `merge-panel-${props.merge.submission_id}`;
	return (
		<>
			<tr>
				<td>{props.rank}</td>
				<td>{props.merge.project}</td>
				<td>{props.merge.round}</td>
				<td>
					<span class={`badge badge--${props.merge.status}`}>{props.merge.status}</span>
				</td>
				<td>{formatNumber(props.merge.score)}</td>
				<td>
					<ValueBar value={props.merge.risk} />
				</td>
				<td>
					<ValueBar value={props.merge.impact} />
				</td>
				<td>{props.merge.files.length}</td>
				<td>
					<code>{shortCommit(props.merge.commit)}</code>
				</td>
				<td>
					<div class="actions">
						<button
							type="button"
							aria-expanded={props.panel === "details"}
							aria-controls={panelId()}
							onClick={() => props.toggle("details")}
						>
							Details
						</button>
						<Show when={props.merge.status === "merged" || props.panel === "revert"}>
							<button
								type="button"
								class="danger"
								aria-expanded={props.panel === "revert"}
								aria-controls={panelId()}
								onClick={() => props.toggle("revert")}
							>
								Revert
							</button>
						</Show>
					</div>
				</td>
			</tr>
			<Show when={props.panel}>
				<tr class="panel-row" id={panelId()}>
					<td colSpan={COLUMNS}>
						<Show when={props.panel === "revert"} fallback={<MergeDetails merge={props.merge} />}>
							<RevertPanel merge={props.merge} onDone={props.onDone} />
						</Show>
					</td>
				</tr>
			</Show>
		</>
	);
}

export function MergesTable(props: { merges: Merge[]; onDone: () => void }) {
	const [panels, setPanels] = createSignal<Record<string, Panel>>({});
	const byId = createMemo(() => new Map(props.merges.map((merge) => [merge.submission_id, merge])));
	const ids = createMemo(() => props.merges.map((merge) => merge.submission_id));
	const toggle = (id: string, panel: Panel) =>
		setPanels((current) => ({ ...current, [id]: current[id] === panel ? null : panel }));

	return (
		<Show when={ids().length > 0} fallback={<p>No merges yet.</p>}>
			<div class="table-scroll">
				<table>
					<caption>Merges ranked by risk and impact, highest priority first</caption>
					<thead>
						<tr>
							<th scope="col">Rank</th>
							<th scope="col">Project</th>
							<th scope="col">Round</th>
							<th scope="col">Status</th>
							<th scope="col">Score</th>
							<th scope="col">Risk</th>
							<th scope="col">Impact</th>
							<th scope="col">Files</th>
							<th scope="col">Commit</th>
							<th scope="col">Actions</th>
						</tr>
					</thead>
					<tbody>
						<For each={ids()}>
							{(id, index) => (
								<Show when={byId().get(id)}>
									{(merge) => (
										<MergeRow
											rank={index() + 1}
											merge={merge()}
											panel={panels()[id] ?? null}
											toggle={(panel) => toggle(id, panel)}
											onDone={props.onDone}
										/>
									)}
								</Show>
							)}
						</For>
					</tbody>
				</table>
			</div>
		</Show>
	);
}
