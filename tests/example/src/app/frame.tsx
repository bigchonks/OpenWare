import type { Openware } from "@openware/tool-sdk";
import { AccountPanel } from "../features/account/index.ts";
import { InspectPanel } from "../features/inspect/index.ts";
import { NotesPanel } from "../features/notes/index.ts";
import { VoicePanel } from "../features/voice/index.ts";
import { t } from "../text.ts";
import "./frame.css";

/** The whole tool: the toolbar across the top, the inspected files as the workspace, and the
 * account in the side panel. */
export function Frame(props: { openware: Openware }) {
	return (
		<main class="frame">
			<header class="toolbar">
				<h1>{t("tool.name")}</h1>
				<p>{t("tool.summary")}</p>
			</header>
			<InspectPanel openware={props.openware} />
			<aside class="side-panel" aria-label={t("account.label")}>
				<NotesPanel openware={props.openware} />
				<VoicePanel openware={props.openware} />
				<AccountPanel openware={props.openware} />
			</aside>
		</main>
	);
}
