import { createMemo, For, onCleanup, Show } from "solid-js";
import { resultSummary } from "../../catalog.ts";
import { releases, type ShellTool } from "../../releases.ts";
import { router } from "../../router.ts";
import { type AppMatch, isTagged, searchApps, similarityNote, tagsIn } from "../../search.ts";
import { recent } from "../../services/recent.ts";
import { AppCard } from "../app-card.tsx";
import { AppTile } from "../app-tile.tsx";
import { AppsIcon, ArrowRightIcon, SearchIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { DesktopStrip } from "../openware-download.tsx";
import { TagFilter } from "../tag-filter.tsx";

const SEARCH_ID = "catalog-search";

const typing = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	(target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/** The catalog's search. The "/" key moves focus to it from anywhere on the page. */
function SearchField(props: { query: string }) {
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
		if (typing(event.target) || document.querySelector("dialog[open]") !== null) return;
		event.preventDefault();
		document.getElementById(SEARCH_ID)?.focus();
	};
	document.addEventListener("keydown", onKeyDown);
	onCleanup(() => document.removeEventListener("keydown", onKeyDown));
	return (
		<div class="catalog-search">
			<label class="visually-hidden" for={SEARCH_ID}>
				Search apps
			</label>
			<span class="input-icon">
				<SearchIcon />
				<input
					id={SEARCH_ID}
					type="search"
					placeholder="Search apps, or name software you know"
					autocomplete="off"
					aria-keyshortcuts="/"
					value={props.query}
					onInput={(event) => router.setParam("q", event.currentTarget.value)}
				/>
				<span class="catalog-search__key" aria-hidden="true">
					<kbd>/</kbd>
				</span>
			</span>
		</div>
	);
}

/** Apps this browser opened before, newest first, that are still in the release. */
function RecentApps() {
	const tools = () =>
		recent
			.ids()
			.map((id) => releases.find(id))
			.filter((tool): tool is ShellTool => tool !== undefined);
	return (
		<Show when={tools().length > 0}>
			<section class="catalog-recent" aria-labelledby="recent-heading">
				<h2 id="recent-heading">Recently used</h2>
				<ul class="recent-apps">
					<For each={tools()}>
						{(tool) => (
							<li class="recent-app">
								<AppTile name={tool.name} project={tool.project} />
								<Link href={`/t/${tool.id}`} class="recent-app__link">
									{tool.name}
								</Link>
								<ArrowRightIcon size={16} class="recent-app__arrow" />
							</li>
						)}
					</For>
				</ul>
			</section>
		</Show>
	);
}

function NoMatches() {
	function showAll(): void {
		router.setParam("q", null);
		router.setParam("tag", null);
		document.getElementById(SEARCH_ID)?.focus();
	}
	return (
		<div class="empty-state">
			<SearchIcon size={32} />
			<p class="empty-state__title">No apps match</p>
			<p>Try another word or the name of software you know, or show all apps.</p>
			<button type="button" class="button button--secondary" onClick={showAll}>
				Show all apps
			</button>
		</div>
	);
}

function AppGrid(props: { matches: AppMatch[]; note: string }) {
	return (
		<Show when={props.matches.length > 0} fallback={<NoMatches />}>
			<ul class="grid app-grid">
				<For each={props.matches}>
					{(match) => (
						<li>
							<AppCard
								tool={match.tool}
								headingLevel={3}
								note={match.similar ? props.note : undefined}
							/>
						</li>
					)}
				</For>
			</ul>
		</Show>
	);
}

function Results() {
	const query = () => router.param("q") ?? "";
	const tags = createMemo(() => tagsIn(releases.tools()));
	const selected = () => tags().find((tag) => tag.id === router.param("tag"));
	const search = createMemo(() =>
		searchApps(
			releases.tools().filter((tool) => isTagged(tool, selected()?.id)),
			query(),
		),
	);
	const filtering = () => query().trim() !== "" || selected() !== undefined;
	return (
		<>
			<Show when={!filtering()}>
				<RecentApps />
			</Show>
			<section class="catalog-results" aria-labelledby="results-heading">
				<TagFilter
					tags={tags()}
					selected={selected()?.id}
					choose={(id) => router.setParam("tag", id)}
				/>
				<div class="catalog-results__header">
					<h2 id="results-heading">
						{selected()?.label ?? (query().trim() === "" ? "All apps" : "Search results")}
					</h2>
					<p class="catalog-results__count" aria-live="polite">
						{resultSummary(search().matches.length, query(), selected()?.label, search().software)}
					</p>
				</div>
				<AppGrid matches={search().matches} note={similarityNote(search(), query())} />
			</section>
		</>
	);
}

/** The app catalog at /apps. The search lives in the address as ?q= and the tag as ?tag=. */
export function CatalogPage() {
	const published = () => releases.tools().length > 0;
	return (
		<section class="page catalog" aria-labelledby="catalog-heading">
			<Show when={releases.openwareApp()}>
				{(openware) => <DesktopStrip openware={openware()} />}
			</Show>
			<header class="catalog__header">
				<h1 id="catalog-heading">Apps</h1>
				<p class="lead">Apps for everyday work with files. Open one to start.</p>
				<Show when={published()}>
					<SearchField query={router.param("q") ?? ""} />
				</Show>
			</header>
			<Show
				when={published()}
				fallback={
					<div class="empty-state">
						<AppsIcon size={32} />
						<p class="empty-state__title">No apps yet</p>
						<p>Apps appear here as soon as they are published. Check back soon.</p>
					</div>
				}
			>
				<Results />
			</Show>
		</section>
	);
}
