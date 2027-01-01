import { createMemo, Show } from "solid-js";
import type { Scores } from "../api.ts";
import { formatNumber, formatPercent } from "../format.ts";
import { appName } from "../names.ts";
import { scoresByProject, weightShares } from "../scores.ts";
import { FlagsTable } from "./flags-table.tsx";
import { Hotkey } from "./hotkey.tsx";
import { Keyed } from "./keyed.tsx";
import { ValueBar } from "./value-bar.tsx";

function WeightsTable(props: { weights: Record<string, number> }) {
	const shares = createMemo(() => weightShares(props.weights));
	return (
		<Show when={shares().length > 0} fallback={<p>No weights yet.</p>}>
			<div class="table-scroll">
				<table class="compact">
					<caption>Weight share by miner</caption>
					<thead>
						<tr>
							<th scope="col">Rank</th>
							<th scope="col">Miner</th>
							<th scope="col">Weight</th>
							<th scope="col">Share</th>
						</tr>
					</thead>
					<tbody>
						<Keyed each={shares()} key={(row) => row.hotkey}>
							{(row, index) => (
								<tr>
									<td class="rank">{index() + 1}</td>
									<th scope="row">
										<Hotkey hotkey={row().hotkey} full />
									</th>
									<td>{formatNumber(row().weight, 4)}</td>
									<td>
										<ValueBar value={row().share} label={formatPercent(row().share)} />
									</td>
								</tr>
							)}
						</Keyed>
					</tbody>
				</table>
			</div>
		</Show>
	);
}

export function ScoresSection(props: { scores: Scores }) {
	const projects = createMemo(() => scoresByProject(props.scores.scores));
	return (
		<div class="scores">
			<WeightsTable weights={props.scores.weights} />
			<FlagsTable flags={props.scores.flags ?? []} />
			<Show when={projects().length > 0} fallback={<p>No miner scores yet.</p>}>
				<Keyed each={projects()} key={(project) => project.project}>
					{(project) => (
						<div class="table-scroll">
							<table class="compact">
								<caption>Miner scores for {appName(project().project, undefined)}</caption>
								<thead>
									<tr>
										<th scope="col">Rank</th>
										<th scope="col">Miner</th>
										<th scope="col">Score</th>
									</tr>
								</thead>
								<tbody>
									<Keyed each={project().miners} key={(miner) => miner.hotkey}>
										{(miner, index) => (
											<tr>
												<td class="rank">{index() + 1}</td>
												<th scope="row">
													<Hotkey hotkey={miner().hotkey} full />
												</th>
												<td>
													<ValueBar value={miner().score} />
												</td>
											</tr>
										)}
									</Keyed>
								</tbody>
							</table>
						</div>
					)}
				</Keyed>
			</Show>
		</div>
	);
}
