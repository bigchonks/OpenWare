import { type JSX, Show } from "solid-js";
import type { Issue } from "../../../model/accessibility-check.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { t } from "../../../text.ts";
import { chooseIssue, chosenIssue, type Fix, fixesOf, issueKey } from "../state.ts";

/** Makes the button that offers the fixes of the chosen issue. */
export type FixMenu = (fixes: readonly { readonly label: string; run(): void }[]) => JSX.Element;

/** What an issue is about: an object with its slide, or a slide. */
function subjectOf({ object, position }: Issue): string {
	if (object === null) return t("slide.untitled", { number: position });
	return t("accessibility.object", { name: object, number: position });
}

/** Chooses an issue, and shows and selects what it is about. */
function goTo(session: Session, issue: Issue): void {
	const { object, position } = issue;
	chooseIssue(issueKey(issue));
	runCommand(session, "slide.select", { slide: position });
	if (object !== null) runCommand(session, "object.select", { objects: [object] });
}

/** An issue, as a button that chooses it, with its fixes beside it once it is chosen. */
export function IssueItem(props: {
	session: Session;
	issue: Issue;
	fixMenu: FixMenu;
	/** Follows a fix, which may have taken the issue off the list. */
	onFixed: () => void;
}) {
	const isChosen = () => {
		const chosen = chosenIssue();
		return chosen !== undefined && issueKey(chosen) === issueKey(props.issue);
	};
	const choose = (event: MouseEvent & { currentTarget: HTMLElement }) => {
		// Not every browser gives a button the focus on a click.
		event.currentTarget.focus();
		goTo(props.session, props.issue);
	};
	const fix = ({ command, args }: Fix) => {
		const { session, onFixed } = props;
		goTo(session, props.issue);
		runCommand(session, command, args);
		onFixed();
	};
	const fixes = () =>
		fixesOf(props.issue).map((each) => ({
			label: t(`accessibility.${each.name}`),
			run: () => fix(each),
		}));
	return (
		<li class="issue-list__issue" aria-label={subjectOf(props.issue)}>
			<button
				type="button"
				class="issue-list__name"
				aria-pressed={isChosen()}
				title={subjectOf(props.issue)}
				onClick={choose}
			>
				{subjectOf(props.issue)}
			</button>
			<Show when={isChosen() && fixes().length > 0}>{props.fixMenu(fixes())}</Show>
		</li>
	);
}
