import type { Suite } from "@suite/tool-sdk";
import { AccountPanel } from "../features/account/index.ts";
import { InspectPanel } from "../features/inspect/index.ts";
import { t } from "../text.ts";
import "./frame.css";

/** The whole tool: the toolbar across the top, the inspected files as the workspace, and the
 * account in the side panel. */
export function Frame(props: { suite: Suite }) {
	return (
		<main class="frame">
			<header class="toolbar">
				<h1>{t("tool.name")}</h1>
				<p>{t("tool.summary")}</p>
			</header>
			<InspectPanel suite={props.suite} />
			<aside class="side-panel" aria-label={t("account.label")}>
				<AccountPanel suite={props.suite} />
			</aside>
		</main>
	);
}
