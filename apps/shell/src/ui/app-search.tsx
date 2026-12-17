import { type Component, createEffect, createMemo, createSignal, For, on, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { appHref, isDesktop } from "../downloads.ts";
import { releases, type ShellTool } from "../releases.ts";
import { router } from "../router.ts";
import { fold, searchApps, similarityNote } from "../search.ts";
import { recent } from "../services/recent.ts";
import { AppTile } from "./app-tile.tsx";
import {
	AppsIcon,
	ArrowRightIcon,
	FileIcon,
	type IconProps,
	SearchIcon,
	SettingsIcon,
	UserIcon,
} from "./icons.tsx";

const APP_LIMIT = 6;

const PAGES: { href: string; label: string; icon: Component<IconProps> }[] = [
	{ href: "/apps", label: "All apps", icon: AppsIcon },
	{ href: "/files", label: "Files", icon: FileIcon },
	{ href: "/settings", label: "Settings", icon: SettingsIcon },
	{ href: "/account", label: "Account", icon: UserIcon },
];

interface Option {
	href: string;
	label: string;
	detail?: string;
	tool?: ShellTool;
	icon?: Component<IconProps>;
}

interface Group {
	label: string;
	options: Option[];
}

/** Recently used apps first, then the rest in release order. */
function idleApps(): ShellTool[] {
	const used = recent
		.ids()
		.map((id) => releases.find(id))
		.filter((tool): tool is ShellTool => tool !== undefined);
	return [...used, ...releases.tools().filter((tool) => !used.includes(tool))];
}

function appOption(tool: ShellTool, note?: string): Option {
	const kind = isDesktop(tool) ? "Desktop app" : tool.description;
	return { href: appHref(tool), label: tool.name, detail: note ?? kind, tool };
}

function groupsFor(query: string): Group[] {
	const words = query.trim();
	if (words === "") {
		return [
			{
				label: "Apps",
				options: idleApps()
					.slice(0, APP_LIMIT)
					.map((tool) => appOption(tool)),
			},
			{ label: "Pages", options: PAGES },
		].filter((group) => group.options.length > 0);
	}
	const search = searchApps(releases.tools(), words);
	const note = similarityNote(search, words);
	const apps = search.matches
		.slice(0, APP_LIMIT)
		.map((match) => appOption(match.tool, match.similar ? note : undefined));
	const pages = PAGES.filter((page) => fold(page.label).includes(fold(words)));
	const catalog: Option = {
		href: `/apps?q=${encodeURIComponent(words)}`,
		label: `Search the catalog for “${words}”`,
		icon: SearchIcon,
	};
	return [
		{ label: "Apps", options: apps },
		{ label: "Pages", options: pages },
		{ label: "Catalog", options: [catalog] },
	].filter((group) => group.options.length > 0);
}

function OptionRow(props: { id: string; option: Option; active: boolean; onOpen: () => void }) {
	return (
		<a
			id={props.id}
			class="app-search__option"
			role="option"
			tabindex="-1"
			href={props.option.href}
			aria-selected={props.active}
			onClick={(event) => {
				if (event.button !== 0 || event.metaKey || event.ctrlKey) return;
				event.preventDefault();
				props.onOpen();
			}}
		>
			<Show
				when={props.option.tool}
				fallback={
					<span class="app-search__glyph">
						<Dynamic component={props.option.icon ?? SearchIcon} size={18} />
					</span>
				}
			>
				{(tool) => <AppTile name={tool().name} project={tool().project} />}
			</Show>
			<span class="app-search__text">
				<span class="app-search__name">{props.option.label}</span>
				<Show when={props.option.detail}>
					<span class="app-search__detail">{props.option.detail}</span>
				</Show>
			</span>
			<ArrowRightIcon size={16} class="app-search__go" />
		</a>
	);
}

/** The results as a listbox of grouped options. `active` is the option the arrow keys are on. */
function ResultList(props: {
	id: string;
	groups: Group[];
	active: Option | undefined;
	idOf: (option: Option) => string;
	onOpen: (option: Option) => void;
}) {
	let list: HTMLDivElement | undefined;
	createEffect(() => {
		if (props.active !== undefined)
			list?.querySelector(`#${props.idOf(props.active)}`)?.scrollIntoView({ block: "nearest" });
	});
	return (
		<div ref={list} id={props.id} class="app-search__list" role="listbox" aria-label="Results">
			<For each={props.groups}>
				{(group) => (
					// biome-ignore lint/a11y/useSemanticElements: a group of options in a listbox
					<div class="app-search__group" role="group" aria-label={group.label}>
						<p class="app-search__group-label" aria-hidden="true">
							{group.label}
						</p>
						<For each={group.options}>
							{(option) => (
								<OptionRow
									id={props.idOf(option)}
									option={option}
									active={props.active === option}
									onOpen={() => props.onOpen(option)}
								/>
							)}
						</For>
					</div>
				)}
			</For>
		</div>
	);
}

/**
 * Quick search's field over the apps and pages, with its results below it, as a combobox. Before
 * anything is typed it lists the apps and pages; the arrow keys move through the results, starting
 * on the first, and Enter opens the chosen one.
 */
export function AppSearch(props: {
	id: string;
	label: string;
	placeholder: string;
	onOpen?: () => void;
}) {
	const [query, setQuery] = createSignal("");
	const [index, setIndex] = createSignal(-1);
	const typed = () => query().trim() !== "";
	const groups = createMemo(() => groupsFor(query()));
	const options = createMemo(() => groups().flatMap((group) => group.options));
	const active = () => options()[index()];
	const idOf = (option: Option) => `${props.id}-option-${options().indexOf(option)}`;
	const activeId = () => {
		const option = active();
		return option === undefined ? undefined : idOf(option);
	};

	createEffect(on(options, () => setIndex(options().length > 0 ? 0 : -1)));

	function open(option: Option): void {
		setQuery("");
		props.onOpen?.();
		router.navigate(option.href);
	}

	function move(step: number): boolean {
		const count = options().length;
		const from = index() < 0 && step < 0 ? 0 : index();
		if (count > 0) setIndex((from + step + count) % count);
		return true;
	}

	function openChosen(): boolean {
		const chosen = active();
		if (chosen !== undefined) open(chosen);
		return chosen !== undefined;
	}

	const KEYS: Record<string, () => boolean> = {
		ArrowDown: () => move(1),
		ArrowUp: () => move(-1),
		Enter: openChosen,
	};

	return (
		<div class="app-search">
			<div class="app-search__field">
				<SearchIcon />
				<label class="visually-hidden" for={props.id}>
					{props.label}
				</label>
				<input
					id={props.id}
					type="text"
					role="combobox"
					enterkeyhint="search"
					autocomplete="off"
					spellcheck={false}
					placeholder={props.placeholder}
					aria-expanded={options().length > 0}
					aria-controls={`${props.id}-results`}
					aria-autocomplete="list"
					aria-activedescendant={activeId()}
					data-autofocus=""
					value={query()}
					onInput={(event) => setQuery(event.currentTarget.value)}
					onKeyDown={(event) => {
						if (KEYS[event.key]?.() === true) event.preventDefault();
					}}
				/>
			</div>
			<div class="app-search__results" hidden={options().length === 0}>
				<Show when={typed() && groups()[0]?.label !== "Apps"}>
					<p class="app-search__none">No apps match. Try the name of software you know.</p>
				</Show>
				<ResultList
					id={`${props.id}-results`}
					groups={groups()}
					active={active()}
					idOf={idOf}
					onOpen={open}
				/>
			</div>
		</div>
	);
}
