import { Show } from "solid-js";
import { t } from "../../../text.ts";
import { chosenIssue } from "../state.ts";
import "./issue-help.css";

/** Why the chosen issue matters, and how to fix it. */
export function IssueHelp() {
	const kind = () => chosenIssue()?.kind;
	return (
		<section class="issue-help" aria-labelledby="issue-help-title">
			<h3 id="issue-help-title">{t("accessibility.information")}</h3>
			<Show when={kind()} fallback={<p>{t("accessibility.choose")}</p>}>
				{(chosen) => (
					<>
						<h4>{t("accessibility.why")}</h4>
						<p>{t(`accessibility.why-${chosen()}`)}</p>
						<h4>{t("accessibility.how")}</h4>
						<p>{t(`accessibility.how-${chosen()}`)}</p>
					</>
				)}
			</Show>
		</section>
	);
}
