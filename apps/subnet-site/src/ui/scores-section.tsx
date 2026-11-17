import { createMemo, Show } from "solid-js";
import type { Scores } from "../api.ts";
import { formatNumber, formatPercent } from "../format.ts";
import { scoresByProject, weightShares } from "../scores.ts";
import { Keyed } from "./keyed.tsx";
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
					<Keyed each={shares()} key={(row) => row.hotkey}>
						{(row) => (
							<tr>
								<th scope="row">
									<code>{row().hotkey}</code>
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
		</Show>
	);
}

export function ScoresSection(props: { scores: Scores }) {
	const projects = createMemo(() => scoresByProject(props.scores.scores));
	return (
		<div class="scores">
			<Show when={projects().length > 0} fallback={<p>No miner scores yet.</p>}>
				<Keyed each={projects()} key={(project) => project.project}>
					{(project) => (
						<table class="compact">
							<caption>Miner scores for {project().project}</caption>
							<thead>
								<tr>
									<th scope="col">Hotkey</th>
									<th scope="col">Score</th>
								</tr>
							</thead>
							<tbody>
								<Keyed each={project().miners} key={(miner) => miner.hotkey}>
									{(miner) => (
										<tr>
											<th scope="row">
												<code>{miner().hotkey}</code>
											</th>
											<td>
												<ValueBar value={miner().score} />
											</td>
										</tr>
									)}
								</Keyed>
							</tbody>
						</table>
					)}
				</Keyed>
			</Show>
			<WeightsTable weights={props.scores.weights} />
		</div>
	);
}
