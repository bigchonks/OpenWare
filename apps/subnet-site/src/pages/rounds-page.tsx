import { getRounds } from "../api.ts";
import { createPolled } from "../polled.ts";
import { settings } from "../settings.ts";
import { Loaded, Updated } from "../ui/loaded.tsx";
import { RoundsTable } from "../ui/rounds-table.tsx";

export function RoundsPage() {
	const rounds = createPolled(settings.coordinator, (connection) => getRounds(connection, 100));
	return (
		<>
			<h1>Rounds</h1>
			<Updated polled={rounds} />
			<Loaded polled={rounds}>{(loaded) => <RoundsTable rounds={loaded()} />}</Loaded>
		</>
	);
}
