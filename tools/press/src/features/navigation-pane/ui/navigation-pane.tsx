import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { X } from "lucide-solid";
import { createUniqueId, type JSX, Match, Switch } from "solid-js";
import { closeCoveringPane } from "../../../model/covering-pane.ts";
import { navigationTab } from "../../../model/navigation.ts";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { chooseTab, closePane } from "../state.ts";
import { HeadingTree } from "./heading-tree.tsx";
import { PageList, type PagePictures } from "./page-list.tsx";
import "./navigation-pane.css";

/** The Navigation pane: its search box above the headings, the pages and what was found. */
export function NavigationPane(props: {
	session: HeadlessSession;
	/** The box that searches the document. */
	search: JSX.Element;
	/** What the Results tab shows. */
	results: () => JSX.Element;
	picture: PagePictures;
}) {
	const id = createUniqueId();
	const close = { label: t("navigation.close"), run: () => closePane(props.session) };
	closeCoveringPane(close.run);
	return (
		<section class="navigation-pane side-panel--closable" aria-labelledby={`${id}-title`}>
			<div class="panel-header">
				<h2 id={`${id}-title`}>{t("navigation.title")}</h2>
				<IconButton name={t("navigation.close")} action={close} icon={X} />
			</div>
			{props.search}
			<DialogTabs
				id={id}
				labelledBy={`${id}-title`}
				tabs={[
					{ key: "headings", label: t("navigation.headings") },
					{ key: "pages", label: t("navigation.pages") },
					{ key: "results", label: t("find.results") },
				]}
				chosen={navigationTab()}
				onChoose={(tab) => chooseTab(props.session, tab)}
			/>
			<div
				id={`${id}-panel`}
				class="navigation-pane__panel"
				role="tabpanel"
				aria-labelledby={`${id}-${navigationTab()}`}
			>
				<Switch fallback={props.results()}>
					<Match when={navigationTab() === "headings"}>
						<HeadingTree session={props.session} />
					</Match>
					<Match when={navigationTab() === "pages"}>
						<PageList session={props.session} picture={props.picture} />
					</Match>
				</Switch>
			</div>
		</section>
	);
}
