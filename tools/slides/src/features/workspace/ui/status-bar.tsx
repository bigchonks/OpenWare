import { t } from "../../../text.ts";
import { statusText } from "../state.ts";
import "./status-bar.css";

/** The bar along the bottom, which tells the current slide's position. */
export function StatusBar() {
	return (
		<footer class="status-bar">
			<p role="status" aria-label={t("status.name")}>
				{statusText()}
			</p>
		</footer>
	);
}
