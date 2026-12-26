import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createUniqueId, Show } from "solid-js";
import type { FormatBox } from "../../../model/chosen-format.ts";
import { MenuButton } from "../../../shared/ui/menu-button.tsx";
import { t } from "../../../text.ts";
import {
	clearFormat,
	findInActions,
	formatActions,
	hasFormat,
	isExpanded,
	type RunOnAll,
	readingActions,
	setIsExpanded,
	specialActions,
} from "../state.ts";
import { SearchOptions } from "./search-options.tsx";
import "./advanced-find.css";

/** What the Find and Replace dialog gives its advanced part. */
interface FindParts {
	/** Whether the Find tab shows, and not the Replace one. */
	readonly isFindTab: boolean;
	/** The box that the cursor was in last. */
	readonly box: FormatBox;
	/** Whether there is anything to look for. */
	readonly canSearch: boolean;
	/** Puts a code in that box where its cursor is. */
	readonly onInsert: (code: string) => void;
	/** Puts the focus back in that box. */
	readonly onLeave: () => void;
	readonly run: RunOnAll;
}

/** The buttons for the formatting and the special characters of the box that the cursor was in last. */
function BoxTools(props: FindParts & { session: HeadlessSession }) {
	const clear = () => {
		clearFormat(props.session, props.box);
		props.onLeave();
	};
	return (
		<fieldset class="advanced-find__box">
			<legend>
				{props.box === "find" ? t("advanced-find.for-find") : t("advanced-find.for-replace")}
			</legend>
			<MenuButton
				label={t("advanced-find.format")}
				actions={formatActions(props.session, props.box, props.onLeave)}
			/>
			<MenuButton
				label={t("advanced-find.special")}
				actions={specialActions(props.box, props.onInsert)}
			/>
			<button type="button" disabled={!hasFormat(props.box)} onClick={clear}>
				{t("advanced-find.no-formatting")}
			</button>
		</fieldset>
	);
}

/** What the Find and Replace dialog offers beside its boxes: everything that finds all matches at once, and behind More how it searches. */
export function AdvancedFind(props: FindParts & { session: HeadlessSession }) {
	const id = createUniqueId();
	return (
		<div class="advanced-find">
			<div class="advanced-find__buttons">
				<button
					type="button"
					aria-expanded={isExpanded()}
					aria-controls={id}
					onClick={() => setIsExpanded(!isExpanded())}
				>
					{isExpanded() ? t("advanced-find.less") : t("advanced-find.more")}
				</button>
				<Show when={props.isFindTab}>
					<MenuButton
						label={t("advanced-find.reading-highlight")}
						actions={readingActions(props.run, props.canSearch)}
					/>
					<MenuButton
						label={t("advanced-find.find-in")}
						disabled={!props.canSearch}
						actions={findInActions(props.run)}
					/>
				</Show>
			</div>
			<div id={id} class="advanced-find__more" hidden={!isExpanded()}>
				<Show when={isExpanded()}>
					<SearchOptions session={props.session} />
					<BoxTools {...props} />
				</Show>
			</div>
		</div>
	);
}
