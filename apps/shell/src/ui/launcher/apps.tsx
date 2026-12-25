import { createMemo, createSignal, For, type JSX, Match, Show, Switch } from "solid-js";
import { formatBytes } from "../../format.ts";
import { releases } from "../../releases.ts";
import { isTagged, searchApps, similarityNote, tagsIn, tagsOf } from "../../search.ts";
import { type LibraryApp, library, onComputer } from "../../services/library.ts";
import { AppTile } from "../app-tile.tsx";
import { dismissOn } from "../dismiss.ts";
import { MoreIcon, SearchIcon } from "../icons.tsx";
import { TagFilter } from "../tag-filter.tsx";
import { projectOf } from "./home.tsx";
import { AppMenu } from "./menu.tsx";

export const SEARCH_ID = "launcher-search";

/** The button at a card's corner, which opens what else can be done with an installed app. */
function More(props: { app: LibraryApp }) {
	const [open, setOpen] = createSignal(false);
	let root: HTMLDivElement | undefined;
	let toggle: HTMLButtonElement | undefined;
	dismissOn(open, () => setOpen(false), { root: () => root, toggle: () => toggle });
	return (
		<div ref={root} class="store-app__more">
			<button
				ref={toggle}
				type="button"
				class="button button--quiet button--icon button--small"
				aria-label={`More for ${props.app.name}`}
				title="More"
				aria-haspopup="menu"
				aria-expanded={open()}
				onClick={() => setOpen(!open())}
			>
				<MoreIcon size={18} />
			</button>
			<AppMenu app={props.app} open={open()} onCard close={() => setOpen(false)} />
		</div>
	);
}

/** What stands beside a card's button: what an install has done, or what there is to know. */
function Standing(props: { app: LibraryApp }) {
	const text = () => {
		if (props.app.busy?.kind === "removing") return "Uninstalling";
		if (props.app.running) return "Open now";
		if (onComputer(props.app))
			return props.app.standing === "update" ? "Update ready" : "Installed";
		return props.app.installable ? formatBytes(props.app.size) : "Not for this computer";
	};
	return (
		<Show
			when={props.app.busy?.kind === "installing" && props.app.busy}
			fallback={
				<span
					class="store-app__standing"
					data-update={props.app.standing === "update" || undefined}
				>
					{text()}
				</span>
			}
		>
			{(activity) => (
				<progress
					class="store-app__progress"
					value={activity().total > 0 ? activity().received / activity().total : 0}
					max={1}
					aria-label={`Installing ${props.app.name}`}
				/>
			)}
		</Show>
	);
}

function Actions(props: { app: LibraryApp }) {
	const button = (label: string, look: string, run: () => void): JSX.Element => (
		<button type="button" class={`button button--small button--${look}`} onClick={run}>
			{label}
			<span class="visually-hidden"> {props.app.name}</span>
		</button>
	);
	const install = () => void library.install(props.app.id);
	return (
		<Show when={props.app.busy === null}>
			<Switch>
				<Match when={onComputer(props.app)}>
					<Show when={props.app.standing === "update"}>{button("Update", "primary", install)}</Show>
					{button("Open", "secondary", () => void library.start(props.app.id))}
				</Match>
				<Match when={props.app.installable}>{button("Install", "primary", install)}</Match>
			</Switch>
		</Show>
	);
}

function StoreApp(props: { app: LibraryApp; note: string | undefined }) {
	const tool = () => releases.find(props.app.id);
	const tags = () => {
		const known = tool();
		return known === undefined ? [] : tagsOf(known);
	};
	return (
		<li class="store-app">
			<div class="store-app__head">
				<AppTile name={props.app.name} project={projectOf(props.app)} />
				<div class="store-app__title">
					<h2 class="store-app__name">{props.app.name}</h2>
					<Show
						when={
							props.note ??
							tags()
								.map((tag) => tag.label)
								.join(", ")
						}
					>
						{(line) => <p class="store-app__tags">{line()}</p>}
					</Show>
				</div>
				<Show when={onComputer(props.app) && props.app.busy === null}>
					<More app={props.app} />
				</Show>
			</div>
			<Show
				when={props.app.problem ?? props.app.notice}
				fallback={<p class="store-app__about">{tool()?.description}</p>}
			>
				{(problem) => (
					<p class="store-app__problem" role="alert">
						{problem()}
					</p>
				)}
			</Show>
			<div class="store-app__foot">
				<Standing app={props.app} />
				<Actions app={props.app} />
			</div>
		</li>
	);
}

function Nothing(props: { showAll: () => void }) {
	return (
		<div class="empty-state">
			<SearchIcon size={32} />
			<p class="empty-state__title">No apps match</p>
			<p>Try another word, or the name of software you know.</p>
			<button type="button" class="button button--secondary" onClick={() => props.showAll()}>
				Show all apps
			</button>
		</div>
	);
}

/** Every app the platform offers, with a search, the tags that filter it, and the updates. */
export function AppsScreen() {
	const [query, setQuery] = createSignal("");
	const [tag, setTag] = createSignal<string | null>(null);
	const known = () => releases.tools().filter((tool) => library.find(tool.id) !== undefined);
	const tags = createMemo(() => tagsIn(known()));
	const selected = () => tags().find(({ id }) => id === tag())?.id;
	const search = createMemo(() =>
		searchApps(
			known().filter((tool) => isTagged(tool, selected())),
			query(),
		),
	);
	// The ids keep their cards when the program says something new about an app.
	const shown = createMemo(() => search().matches.map((match) => match.tool.id));
	const note = (id: string) =>
		search().matches.some((match) => match.tool.id === id && match.similar)
			? similarityNote(search(), query())
			: undefined;
	const waiting = () => library.outdated().filter((app) => app.busy === null).length;
	const loading = () => known().length === 0 && !library.state()?.problem;
	return (
		<div class="store">
			<header class="store__head">
				<h1>Apps</h1>
				<span class="input-icon store__search">
					<SearchIcon />
					<input
						id={SEARCH_ID}
						type="search"
						aria-label="Search apps"
						placeholder="Search apps, or name software you know"
						autocomplete="off"
						value={query()}
						onInput={(event) => setQuery(event.currentTarget.value)}
					/>
				</span>
				<Show when={waiting() > 0}>
					<button type="button" class="button button--primary" onClick={() => library.updateAll()}>
						{waiting() === 1 ? "Update 1 app" : `Update ${waiting()} apps`}
					</button>
				</Show>
			</header>
			<TagFilter tags={tags()} selected={selected()} choose={setTag} />
			<Show when={library.state()?.problem}>
				{(problem) => (
					<p class="store__offline">
						{problem()} Installed apps still open.{" "}
						<button type="button" class="auth__link" onClick={() => void library.refresh()}>
							Try again
						</button>
					</p>
				)}
			</Show>
			<Show when={loading()}>
				<p class="loading">
					<span class="spinner" aria-hidden="true" />
					Loading apps...
				</p>
			</Show>
			<Show when={known().length > 0 && shown().length === 0}>
				<Nothing
					showAll={() => {
						setQuery("");
						setTag(null);
						document.getElementById(SEARCH_ID)?.focus();
					}}
				/>
			</Show>
			<ul class="store__grid">
				<For each={shown()}>
					{(id) => (
						<Show when={library.find(id)}>{(app) => <StoreApp app={app()} note={note(id)} />}</Show>
					)}
				</For>
			</ul>
		</div>
	);
}
