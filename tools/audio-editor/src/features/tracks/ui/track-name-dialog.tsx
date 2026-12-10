import { Show } from "solid-js";
import { NameDialog } from "../../../shared/ui/name-dialog.tsx";
import { t } from "../../../text.ts";
import { renameTrack, renaming, setRenaming } from "../state.ts";

/** The Set Track Name dialog, open while Rename Track asks for a track's new name. */
export function TrackNameDialog() {
	return (
		<Show when={renaming()}>
			{(track) => (
				<NameDialog
					title={t("Set Track Name")}
					label={t("Track name")}
					value={track().name}
					onOk={(name) => renameTrack(track(), name)}
					onClose={() => setRenaming(undefined)}
				/>
			)}
		</Show>
	);
}
