import { createMemo, Show } from "solid-js";
import type { Scores } from "../api.ts";
import { formatNumber, formatPercent } from "../format.ts";
import { weightShares } from "../scores.ts";
import { FlagsTable } from "./flags-table.tsx";
import { Hotkey } from "./hotkey.tsx";
import { Keyed } from "./keyed.tsx";
import { ValueBar } from "./value-bar.tsx";

function WeightsTable(props: { scores: Scores }) {
	const shares = createMemo(() => weightShares(props.scores.worth, props.scores.weights));
	return (
		<Show when={shares().length > 0} fallback={<p>Nobody has merged work yet.</p>}>
			<div class="table-scroll">
				<table class="compact">
					<caption>Miners by weight</caption>
					<thead>
						<tr>
							<th scope="col">Rank</th>
							<th scope="col">Miner</th>
							<th scope="col">Merged work</th>
							<th scope="col">Weight</th>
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
									<td>{formatNumber(row().worth, 1)}</td>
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
	return (
		<div class="scores">
			<WeightsTable scores={props.scores} />
			<FlagsTable flags={props.scores.flags ?? []} />
		</div>
	);
}
