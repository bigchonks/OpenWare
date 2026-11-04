import { createMemo, For, Show } from "solid-js";
import type { Scores } from "../api.ts";
import { formatNumber, formatPercent } from "../format.ts";
import { scoresByProject, weightShares } from "../scores.ts";
import { ValueBar } from "./value-bar.tsx";

function WeightsTable(props: { weights: Record<string, number> }) {
	const shares = createMemo(() => weightShares(props.weights));
	return (
		<Show when={shares().length > 0} fallback={<p>No weights yet.</p>}>
			<table class="compact">
				<caption>Weight share by miner</caption>
				<thead>
					<tr>
						<th scope="col">Hotkey</th>
						<th scope="col">Weight</th>
						<th scope="col">Share</th>
					</tr>
				</thead>
				<tbody>
					<For each={shares()}>
						{(row) => (
							<tr>
								<th scope="row">
									<code>{row.hotkey}</code>
								</th>
								<td>{formatNumber(row.weight, 4)}</td>
								<td>
									<ValueBar value={row.share} label={formatPercent(row.share)} />
								</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</Show>
	);
}

export function ScoresSection(props: { scores: Scores }) {
	return (
		<div class="scores">
			<Show when={props.scores.scores.length > 0} fallback={<p>No miner scores yet.</p>}>
				<For each={scoresByProject(props.scores.scores)}>
					{(project) => (
						<table class="compact">
							<caption>Miner scores for {project.project}</caption>
							<thead>
								<tr>
									<th scope="col">Hotkey</th>
									<th scope="col">Score</th>
								</tr>
							</thead>
							<tbody>
								<For each={project.miners}>
									{(miner) => (
										<tr>
											<th scope="row">
												<code>{miner.hotkey}</code>
											</th>
											<td>
												<ValueBar value={miner.score} />
											</td>
										</tr>
									)}
								</For>
							</tbody>
						</table>
					)}
				</For>
			</Show>
			<WeightsTable weights={props.scores.weights} />
		</div>
	);
}
