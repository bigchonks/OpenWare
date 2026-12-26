import { type ComponentProps, createMemo, For, Show } from "solid-js";
import { t } from "../../../text.ts";
import { issueKey, type KindGroup } from "../state.ts";
import { IssueItem } from "./issue-item.tsx";

/** A kind of issue with how many there are of it, and below it each of them. */
export function KindItem(props: Omit<ComponentProps<typeof IssueItem>, "issue"> & KindGroup) {
	const issues = createMemo(() => new Map(props.issues.map((issue) => [issueKey(issue), issue])));
	// By key, so that a row stays, and keeps the focus, while others come and go.
	const keys = createMemo(() => [...issues().keys()]);
	const title = () =>
		t("accessibility.count", {
			name: t(`accessibility.${props.kind}`),
			count: props.issues.length,
		});
	return (
		<li aria-label={title()}>
			<p class="issue-list__kind">{title()}</p>
			<ul class="issue-list__issues">
				<For each={keys()}>
					{(key) => (
						<Show when={issues().get(key)}>
							{(issue) => (
								<IssueItem
									session={props.session}
									issue={issue()}
									fixMenu={props.fixMenu}
									onFixed={props.onFixed}
								/>
							)}
						</Show>
					)}
				</For>
			</ul>
		</li>
	);
}
