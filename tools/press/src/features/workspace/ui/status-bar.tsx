import type { JSX } from "solid-js";
import { t } from "../../../text.ts";
import "./status-bar.css";

/** The bar along the bottom, which tells the page the cursor is on, then shows what other features give it. */
export function StatusBar(props: { status: string; children: JSX.Element }) {
	return (
		<footer class="status-bar">
			<p role="status" aria-label={t("status.label")}>
				{props.status}
			</p>
			{props.children}
		</footer>
	);
}
