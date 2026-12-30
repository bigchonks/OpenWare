import type { Openware } from "@openware/tool-sdk";
import { For, onMount, Show } from "solid-js";
import { formatBytes } from "../../../shared/format-bytes.ts";
import type { Inspection } from "../logic/build-report.ts";
import { createInspectState } from "../state.ts";
import "./inspect-panel.css";

function FolderIcon() {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			aria-hidden="true"
		>
			<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.5 1.5h4.9A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5Z" />
		</svg>
	);
}

function EmptyHistory() {
	return (
		<div class="empty-state">
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				aria-hidden="true"
			>
				<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
				<path d="M14 3v5h5M9 13h6M9 17h4" />
			</svg>
			<p class="empty-state__title">No files inspected yet.</p>
			<p>Open files to list their size and Adler&#8209;32 checksum.</p>
		</div>
	);
}

function HistoryTable(props: { items: Inspection[] }) {
	return (
		<table class="table">
			<thead>
				<tr>
					<th scope="col">Name</th>
					<th scope="col" class="table__number">
						Size
					</th>
					<th scope="col">Adler-32</th>
				</tr>
			</thead>
			<tbody>
				<For each={props.items}>
					{(item) => (
						<tr>
							<td>{item.name}</td>
							<td class="table__number">{formatBytes(item.size)}</td>
							<td>
								<code>{item.checksum}</code>
							</td>
						</tr>
					)}
				</For>
			</tbody>
		</table>
	);
}

export function InspectPanel(props: { openware: Openware }) {
	const state = createInspectState(props.openware);
	const empty = () => state.history().length === 0;
	onMount(() => void state.load());

	return (
		<section class="workspace inspect-panel" aria-labelledby="inspect-heading">
			<div class="panel-header">
				<h2 id="inspect-heading">Inspect files</h2>
				<div class="inspect-panel__actions">
					<button
						type="button"
						class="primary"
						onClick={() => void state.inspect()}
						disabled={state.busy()}
					>
						<FolderIcon />
						Open files
					</button>
					<button type="button" onClick={() => void state.saveReport()} disabled={empty()}>
						Save report
					</button>
					<button type="button" onClick={() => void state.printReport()} disabled={empty()}>
						Print report
					</button>
					<button type="button" onClick={() => void state.sendReport()} disabled={empty()}>
						Send report
					</button>
					<button type="button" class="quiet" onClick={() => void state.clear()} disabled={empty()}>
						Clear
					</button>
				</div>
				<Show when={state.busy()}>
					<progress class="inspect-panel__progress" aria-label="Inspecting files" />
				</Show>
			</div>
			<Show when={state.error()}>
				{(message) => (
					<p role="alert" class="notice notice--danger">
						{message()}
					</p>
				)}
			</Show>
			<Show when={!empty()} fallback={<EmptyHistory />}>
				<HistoryTable items={state.history()} />
			</Show>
		</section>
	);
}
