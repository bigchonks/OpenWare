import {
	type Component,
	createEffect,
	createSignal,
	For,
	type JSX,
	Match,
	on,
	Show,
	Switch,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import { isDesktop } from "../../downloads.ts";
import { formatEdited } from "../../format.ts";
import { releases } from "../../releases.ts";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import { modalState } from "../../services/modal.ts";
import {
	keepsWork,
	type OpenSession,
	type SaveStatus,
	sessionHref,
	sessions,
} from "../../services/sessions.ts";
import { sidebar } from "../../services/sidebar.ts";
import { openSignIn } from "../../services/sign-in.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import type { SavedSession } from "../../services/work-sessions.ts";
import { AccountMenu } from "../account/account-menu.tsx";
import { AppTile } from "../app-tile.tsx";
import { dismissOn } from "../dismiss.ts";
import {
	AppsIcon,
	ChevronDownIcon,
	CloseIcon,
	FileIcon,
	HomeIcon,
	type IconProps,
	InfoIcon,
	PlusIcon,
	SettingsIcon,
	SidebarIcon,
	TrashIcon,
} from "../icons.tsx";
import { Link } from "../link.tsx";
import { Logo } from "../logo.tsx";
import { QuickSearchButton } from "../quick-search.tsx";

const STATUS_TEXT: Record<SaveStatus, string> = {
	none: "Open",
	unsaved: "Not saved",
	saving: "Saving...",
	saved: "Saved",
	failed: "Not saved",
	view: "View only",
};

const signedIn = () => account.state().status === "signed-in";

/** Where the workspace goes when the session on screen closes: the session shown before, or Home. */
function leave(): void {
	const next = sessions.latest();
	router.navigate(next === undefined ? "/" : sessionHref(next));
}

async function closeSession(session: OpenSession): Promise<void> {
	const kept = ["saved", "saving", "view"].includes(session.status());
	if (!kept) {
		const confirmed = await modalState.open({
			kind: "confirm",
			source: SHELL,
			request: {
				title: `Close ${session.title()}?`,
				message: signedIn()
					? "This session is not saved to your account, so its work is lost when it closes."
					: "Sessions are saved only while you are signed in, so its work is lost when it closes.",
				confirmLabel: "Close session",
				tone: "danger",
			},
		});
		if (!confirmed) return;
	}
	const shown = sessions.active() === session.id && router.route().name === "workspace";
	sessions.close(session.id);
	if (shown) leave();
}

async function deleteSession(session: SavedSession): Promise<void> {
	const confirmed = await modalState.open({
		kind: "confirm",
		source: SHELL,
		request: {
			title: `Delete ${session.title}?`,
			message:
				"It is removed from your account with the pictures, sound and video in it. Your cloud files are kept.",
			confirmLabel: "Delete",
			tone: "danger",
		},
	});
	if (!confirmed) return;
	try {
		await sessions.remove(session.id);
	} catch {
		toastState.show(SHELL, `Could not delete ${session.title}. Try again.`, "error");
	}
}

/** One session in the list: its app's tile and its name, with one action at the end. */
function SessionRow(props: {
	href: string;
	tool: { name: string; project: string };
	title: string;
	detail: string;
	current?: boolean;
	status?: SaveStatus;
	action: JSX.Element;
}) {
	return (
		<li class="sidebar-row" data-current={props.current === true ? "" : undefined}>
			<Link
				href={props.href}
				class="sidebar-row__link"
				title={`${props.title}\n${props.detail}`}
				aria-current={props.current === true ? "page" : undefined}
			>
				<AppTile name={props.tool.name} project={props.tool.project} size="small" />
				<span class="sidebar-row__title">{props.title}</span>
				<Show
					when={
						props.status === "unsaved" || props.status === "failed" || props.status === "saving"
					}
				>
					<span class="sidebar-row__state" data-status={props.status} aria-hidden="true" />
				</Show>
			</Link>
			{props.action}
		</li>
	);
}

function OpenRow(props: { session: OpenSession }) {
	const status = (): SaveStatus =>
		keepsWork(props.session.tool) ? props.session.status() : "unsaved";
	return (
		<SessionRow
			href={sessionHref(props.session)}
			tool={props.session.tool}
			title={props.session.title()}
			detail={`${props.session.tool.name} · ${STATUS_TEXT[status()]}`}
			current={router.route().name === "workspace" && sessions.active() === props.session.id}
			status={status()}
			action={
				<button
					type="button"
					class="button button--quiet button--icon button--small sidebar-row__action"
					aria-label={`Close ${props.session.title()}`}
					title="Close session"
					onClick={() => void closeSession(props.session)}
				>
					<CloseIcon size={14} />
				</button>
			}
		/>
	);
}

function SavedRow(props: { session: SavedSession }) {
	const tool = () => releases.find(props.session.tool);
	return (
		<Show when={tool()}>
			{(app) => (
				<SessionRow
					href={sessionHref(props.session)}
					tool={app()}
					title={props.session.title}
					detail={`${app().name} · Saved ${formatEdited(props.session.modifiedAt)}`}
					action={
						<button
							type="button"
							class="button button--quiet button--icon button--small sidebar-row__action"
							aria-label={`Delete ${props.session.title}`}
							title="Delete session"
							onClick={() => void deleteSession(props.session)}
						>
							<TrashIcon size={14} />
						</button>
					}
				/>
			)}
		</Show>
	);
}

/** Saved sessions of browser apps in the release that are not open in this tab. */
const savedOnly = () =>
	sessions.saved().filter((session) => {
		const tool = releases.find(session.tool);
		return sessions.find(session.id) === undefined && tool !== undefined && !isDesktop(tool);
	});

/** New session: a button that lists the browser apps; choosing one starts a session of it. */
function NewSession() {
	const [open, setOpen] = createSignal(false);
	const apps = () => releases.tools().filter((tool) => !isDesktop(tool));
	let root: HTMLDivElement | undefined;
	let toggle: HTMLButtonElement | undefined;
	dismissOn(open, () => setOpen(false), { root: () => root, toggle: () => toggle });
	return (
		<div ref={root} class="new-session">
			<button
				ref={toggle}
				type="button"
				class="button new-session__toggle"
				aria-expanded={open()}
				aria-controls="new-session-apps"
				onClick={() => setOpen(!open())}
			>
				<PlusIcon />
				<span class="new-session__label">New session</span>
				<ChevronDownIcon size={16} class="new-session__chevron" />
			</button>
			<div id="new-session-apps" class="new-session__panel" hidden={!open()}>
				<p class="new-session__hint">Start a session in</p>
				<For each={apps()}>
					{(tool) => (
						<Link
							href={`/t/${tool.id}`}
							class="new-session__app"
							aria-label={`New ${tool.name} session`}
						>
							<AppTile name={tool.name} project={tool.project} size="small" />
							{tool.name}
						</Link>
					)}
				</For>
			</div>
		</div>
	);
}

/**
 * The account at the foot of the sidebar: who is signed in, or the way to sign in. While the first
 * account check is on its way it holds the place, so a signed-in person never sees Sign in flash.
 */
function AccountFoot() {
	const status = () => account.state().status;
	// The Account page shows the sign-in panel itself, so there the button leads to it.
	const signIn = () => {
		const panel = document.querySelector<HTMLElement>(".account-page .auth [data-autofocus]");
		if (panel === null) void openSignIn();
		else panel.focus();
	};
	return (
		<Switch>
			<Match when={status() === "loading"}>
				<div class="sidebar__account-loading" aria-hidden="true" />
			</Match>
			<Match when={signedIn()}>
				<AccountMenu />
			</Match>
			<Match when={!signedIn()}>
				<div class="sidebar__sign-in">
					<p>Sign in to use the assistant and keep your work on any computer.</p>
					<button type="button" class="button button--primary button--block" onClick={signIn}>
						Sign in
					</button>
				</div>
			</Match>
		</Switch>
	);
}

const isAt = (href: string) =>
	href === "/"
		? router.path() === "/"
		: router.path() === href || router.path().startsWith(`${href}/`);

function PageLink(props: { href: string; icon: Component<IconProps>; children: JSX.Element }) {
	return (
		<Link href={props.href} class="sidebar-link" current={isAt(props.href)}>
			<Dynamic component={props.icon} size={18} />
			{props.children}
		</Link>
	);
}

function Pages() {
	return (
		<nav class="sidebar__pages" aria-label="Main">
			<PageLink href="/" icon={HomeIcon}>
				Home
			</PageLink>
			<PageLink href="/apps" icon={AppsIcon}>
				Apps
			</PageLink>
			<PageLink href="/files" icon={FileIcon}>
				Files
			</PageLink>
			<QuickSearchButton class="sidebar-link" />
		</nav>
	);
}

/**
 * The sidebar beside every page and app: a new session of any browser app, the pages, the sessions
 * open in this tab and the ones saved in the account, and About, the settings and the account at its foot.
 */
export function Sidebar() {
	createEffect(on(sidebar.open, (open) => open && void sessions.refresh()));
	// Over the page on a narrow window, the sidebar gets out of the way once a page is chosen.
	createEffect(on([router.path, router.search], () => sidebar.chosen(), { defer: true }));
	return (
		<aside
			id="sidebar"
			class="sidebar"
			aria-label="Sidebar"
			inert={sidebar.open() ? undefined : true}
		>
			<div class="sidebar__head">
				<span class="sidebar__brand">
					<Logo size={26} />
					Openware
				</span>
				<Show when={releases.environment() === "staging"}>
					<span class="badge badge--warning">Staging</span>
				</Show>
				<button
					type="button"
					class="button button--quiet button--icon button--small sidebar__close"
					aria-label="Close sidebar"
					title="Close sidebar"
					aria-controls="sidebar"
					onClick={() => sidebar.setOpen(false)}
				>
					<SidebarIcon size={18} />
				</button>
			</div>
			<NewSession />
			<Pages />
			<div class="sidebar__sessions">
				<Show when={sessions.open().length > 0}>
					<section aria-labelledby="sidebar-open-heading">
						<h2 id="sidebar-open-heading" class="sidebar__heading">
							Open
						</h2>
						<ul class="sidebar__list">
							<For each={sessions.open()}>{(session) => <OpenRow session={session} />}</For>
						</ul>
					</section>
				</Show>
				<Show when={signedIn() && savedOnly().length > 0}>
					<section aria-labelledby="sidebar-saved-heading">
						<h2 id="sidebar-saved-heading" class="sidebar__heading">
							Recent
						</h2>
						<ul class="sidebar__list">
							<For each={savedOnly()}>{(session) => <SavedRow session={session} />}</For>
						</ul>
					</section>
				</Show>
			</div>
			<div class="sidebar__foot">
				<PageLink href="/about" icon={InfoIcon}>
					About
				</PageLink>
				<PageLink href="/settings" icon={SettingsIcon}>
					Settings
				</PageLink>
				<AccountFoot />
			</div>
		</aside>
	);
}
