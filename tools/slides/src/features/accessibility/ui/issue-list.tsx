import { createMemo, For, Show } from "solid-js";
import type { IssueKind } from "../../../model/accessibility-check.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { t } from "../../../text.ts";
import { issueGroups, SEVERITIES, type Severity } from "../state.ts";
import { IssueHelp } from "./issue-help.tsx";
import type { FixMenu } from "./issue-item.tsx";
import { KindItem } from "./kind-item.tsx";
import "./issue-list.css";

/** What the issues of each severity are listed under. */
const HEADINGS = {
	Error: "accessibility.errors",
	Warning: "accessibility.warnings",
	Tip: "accessibility.tips",
} as const;

/** What the accessibility check finds, worst first, with help on the issue chosen, and a button that checks again. */
export function IssueList(props: { session: Session; fixMenu: FixMenu }) {
	let recheck: HTMLButtonElement | undefined;
	const groups = createMemo(() => new Map(issueGroups().map((group) => [group.kind, group])));
	const severities = createMemo(() => {
		const found = issueGroups().map(({ severity }) => severity);
		return SEVERITIES.filter((severity) => found.includes(severity));
	});
	const kindsOf = (severity: Severity): IssueKind[] =>
		[...groups().values()].filter((group) => group.severity === severity).map(({ kind }) => kind);
	/** Keeps the focus in the pane where the fixed issue had it. */
	const keepFocus = () => {
		if (document.activeElement === document.body) recheck?.focus();
	};
	return (
		<div class="issue-list">
			<h3 id="issue-list-title">{t("accessibility.results")}</h3>
			<ul class="issue-list__severities" aria-labelledby="issue-list-title">
				<For each={severities()} fallback={<li>{t("accessibility.none")}</li>}>
					{(severity) => (
						<li aria-label={t(HEADINGS[severity])}>
							<h4 class={`issue-list__severity issue-list__severity--${severity.toLowerCase()}`}>
								{t(HEADINGS[severity])}
							</h4>
							<ul class="issue-list__kinds">
								<For each={kindsOf(severity)}>
									{(kind) => (
										<Show when={groups().get(kind)}>
											{(group) => (
												<KindItem
													session={props.session}
													fixMenu={props.fixMenu}
													onFixed={keepFocus}
													{...group()}
												/>
											)}
										</Show>
									)}
								</For>
							</ul>
						</li>
					)}
				</For>
			</ul>
			<Show when={severities().length > 0}>
				<IssueHelp />
			</Show>
			<button
				ref={recheck}
				type="button"
				class="issue-list__recheck"
				onClick={() => runCommand(props.session, "review.recheck")}
			>
				{t("accessibility.recheck")}
			</button>
		</div>
	);
}
