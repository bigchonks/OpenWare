import { project } from "../../../model/project.ts";
import { transport } from "../../../model/transport.ts";
import { t } from "../../../text.ts";
import "./status-bar.css";

/** The status bar: what playback is doing and the project rate. */
export function StatusBar() {
	return (
		<footer class="status-bar" role="status" aria-label={t("Status")}>
			<span>{t(`${transport.state}.`)}</span>
			<span>{t("Project rate {rate} Hz", { rate: project.rate })}</span>
		</footer>
	);
}
