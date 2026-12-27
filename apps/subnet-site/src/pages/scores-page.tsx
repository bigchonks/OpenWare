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
				<h1>Miner scores and weights</h1>
				<p>
					Replayed from the ledger exactly as validators compute them. Scores are per app; weights
					combine them by each app's emission share.
				</p>
			</div>
			<Loaded polled={scores}>{(loaded) => <ScoresSection scores={loaded()} />}</Loaded>
			<Updated polled={scores} />
		</>
	);
}
