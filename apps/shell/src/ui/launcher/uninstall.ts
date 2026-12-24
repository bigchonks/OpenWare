import { type LibraryApp, library } from "../../services/library.ts";
import { modalState } from "../../services/modal.ts";
import { SHELL } from "../../services/source.ts";

/** Asks before an app is removed from the computer. */
export async function confirmUninstall(app: LibraryApp): Promise<void> {
	const confirmed = await modalState.open({
		kind: "confirm",
		source: SHELL,
		request: {
			title: `Uninstall ${app.name}?`,
			message: "The program is removed from this computer. Its settings and your saved files stay.",
			confirmLabel: "Uninstall",
			tone: "danger",
		},
	});
	if (confirmed) await library.uninstall(app.id);
}
