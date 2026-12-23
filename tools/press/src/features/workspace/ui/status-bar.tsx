import { t } from "../../../text.ts";
import "./status-bar.css";

/** The bar along the bottom, which tells the page the cursor is on. */
export function StatusBar(props: { status: string }) {
	return (
		<footer class="status-bar">
			<p role="status" aria-label={t("status.label")}>
				{props.status}
			</p>
		</footer>
	);
}
