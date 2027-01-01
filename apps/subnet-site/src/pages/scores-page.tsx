import { getScores } from "../api.ts";
import { createPolled } from "../polled.ts";
import { settings } from "../settings.ts";
import { Loaded, Updated } from "../ui/loaded.tsx";
import { ScoresSection } from "../ui/scores-section.tsx";

export function ScoresPage() {
	const scores = createPolled(settings.coordinator, getScores);
	return (
		<>
			<div class="intro">
				<h1>Miners and their weights</h1>
				<p>
					A miner's weight is their share of what everybody's merged work is worth, in all apps
					together. Work counts for half as much every three days. Replayed from the ledger exactly
					as validators compute it.
				</p>
			</div>
			<Loaded polled={scores}>{(loaded) => <ScoresSection scores={loaded()} />}</Loaded>
			<Updated polled={scores} />
		</>
	);
}
