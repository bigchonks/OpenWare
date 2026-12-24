import { createSignal, For, type JSX, Show } from "solid-js";
import { formatBytes } from "../../format.ts";
import { releases } from "../../releases.ts";
import { inWords, knownAlternatives } from "../../search.ts";
import { account } from "../../services/account.ts";
import { conversation } from "../../services/assistant/conversation.ts";
import { type LibraryApp, library, onComputer } from "../../services/library.ts";
import { modalState } from "../../services/modal.ts";
import { openSignIn, signOut } from "../../services/sign-in.ts";
import { openOutside } from "../../services/window-program.ts";
import { AppTile } from "../app-tile.tsx";
import { Composer } from "../assistant/composer.tsx";
import { TranscriptView } from "../assistant/transcript.tsx";
import { dismissOn } from "../dismiss.ts";
import { UpdateNotice } from "../frame/workspace-frame.tsx";
import { CloseIcon, SettingsIcon } from "../icons.tsx";
import { Logo } from "../logo.tsx";
import { confirmUninstall } from "./uninstall.ts";

/** The project decides an app's colour. The release has it for every app the platform offers. */
const projectOf = (app: LibraryApp) => releases.find(app.id)?.project ?? app.id;

/** How much of an install is done, from 0 to 1, or undefined while nothing is being installed. */
function installed(app: LibraryApp): number | undefined {
	if (app.busy?.kind !== "installing") return undefined;
	return app.busy.total > 0 ? app.busy.received / app.busy.total : 0;
}

/** What a press on the right button, or on the app's menu button, offers. */
function AppMenu(props: { app: LibraryApp; close: () => void }) {
	const item = (label: string, run: () => void) => (
		<button
			type="button"
			role="menuitem"
			class="launcher-menu__item"
			onClick={() => {
				props.close();
				run();
			}}
		>
			{label}
		</button>
	);
	return (
		<div class="launcher-menu" role="menu" aria-label={props.app.name}>
			{item("Open", () => void library.start(props.app.id))}
			<Show when={props.app.standing === "update"}>
				{item(`Update to ${props.app.version}`, () => void library.install(props.app.id))}
			</Show>
			{item("Show in folder", () => void library.reveal(props.app.id))}
			{item("Uninstall", () => void confirmUninstall(props.app))}
		</div>
	);
}

/** An installed app. A press starts it in its own window, and a dot says that it is open. */
function DockApp(props: { app: LibraryApp }) {
	const [menu, setMenu] = createSignal(false);
	let root: HTMLLIElement | undefined;
	let icon: HTMLButtonElement | undefined;
	dismissOn(menu, () => setMenu(false), { root: () => root, toggle: () => icon });
	const state = () => {
		if (props.app.busy?.kind === "removing") return "Uninstalling";
		if (installed(props.app) !== undefined) return "Updating";
		return props.app.standing === "update" ? "Update ready" : "";
	};
	return (
		<li
			ref={root}
			class="dock-app"
			onContextMenu={(event) => {
				event.preventDefault();
				setMenu(true);
			}}
		>
			<button
				ref={icon}
				type="button"
				class="dock-app__open"
				aria-haspopup="menu"
				aria-expanded={menu()}
				disabled={props.app.busy !== null}
				onClick={() => void library.start(props.app.id)}
			>
				<AppTile name={props.app.name} project={projectOf(props.app)} class="dock-app__icon" />
				<span class="dock-app__name">{props.app.name}</span>
				<span class="dock-app__state">{state()}</span>
				<Show when={props.app.running && state() === ""}>
					<span class="dock-app__running">
						<span class="visually-hidden">Open now</span>
					</span>
				</Show>
			</button>
			<Show when={props.app.problem ?? props.app.notice}>
				{(text) => (
					<p class="dock-app__problem" role="alert">
						{text()}
					</p>
				)}
			</Show>
			<Show when={menu()}>
				<AppMenu app={props.app} close={() => setMenu(false)} />
			</Show>
		</li>
	);
}

/** An app that is not on the computer: what it is for, and the button that installs it. */
function OfferedApp(props: { app: LibraryApp }) {
	const about = () => {
		const tool = releases.find(props.app.id);
		const names = tool === undefined ? [] : knownAlternatives(tool, 2);
		return names.length > 0 ? `Does the work of ${inWords(names)}` : (tool?.description ?? "");
	};
	const share = () => installed(props.app);
	return (
		<li class="offer">
			<AppTile name={props.app.name} project={projectOf(props.app)} class="offer__icon" />
			<span class="offer__name">{props.app.name}</span>
			<span class="offer__about" data-problem={props.app.problem === null ? undefined : ""}>
				{props.app.problem ?? about()}
			</span>
			<Show
				when={share() !== undefined}
				fallback={
					<>
						<span class="offer__size">
							{props.app.installable ? formatBytes(props.app.size) : ""}
						</span>
						<button
							type="button"
							class="button button--secondary button--small"
							disabled={!props.app.installable}
							title={props.app.installable ? undefined : "There is no download for this computer"}
							onClick={() => void library.install(props.app.id)}
						>
							Install<span class="visually-hidden"> {props.app.name}</span>
						</button>
					</>
				}
			>
				<progress
					class="offer__progress"
					value={share()}
					max={1}
					aria-label={`Installing ${props.app.name}`}
				/>
			</Show>
		</li>
	);
}

/** The person's name, which opens what concerns their account. */
function AccountMenu(props: { name: string }) {
	const [open, setOpen] = createSignal(false);
	let root: HTMLDivElement | undefined;
	let toggle: HTMLButtonElement | undefined;
	dismissOn(open, () => setOpen(false), { root: () => root, toggle: () => toggle });
	const item = (label: string, run: () => void) => (
		<button
			type="button"
			role="menuitem"
			class="launcher-menu__item"
			onClick={() => {
				setOpen(false);
				run();
			}}
		>
			{label}
		</button>
	);
	return (
		<div ref={root} class="launcher-account">
			<button
				ref={toggle}
				type="button"
				class="launcher-account__name"
				aria-haspopup="menu"
				aria-expanded={open()}
				onClick={() => setOpen(!open())}
			>
				{props.name}
			</button>
			<Show when={open()}>
				<div class="launcher-menu launcher-menu--account" role="menu" aria-label="Account">
					{item("Manage account", () => void openOutside("/account"))}
					{item("Sign out", () => void signOut())}
				</div>
			</Show>
		</div>
	);
}

function Bar() {
	const user = () => account.state().user;
	const waiting = () => library.outdated().filter((app) => app.busy === null).length;
	return (
		<header class="launcher-bar">
			<Logo size={26} />
			<h1 class="launcher-bar__name">Openware</h1>
			<Show when={waiting() > 0}>
				<button
					type="button"
					class="button button--primary button--small"
					onClick={() => library.updateAll()}
				>
					{waiting() === 1 ? "Update 1 app" : `Update ${waiting()} apps`}
				</button>
			</Show>
			<button
				type="button"
				class="button button--quiet button--icon"
				aria-label="Preferences"
				title="Preferences"
				onClick={() => void modalState.open({ kind: "window-about" })}
			>
				<SettingsIcon />
			</button>
			<Show
				when={user()}
				fallback={
					<button
						type="button"
						class="button button--secondary button--small"
						onClick={() => void openSignIn()}
					>
						Sign in
					</button>
				}
			>
				{(known) => <AccountMenu name={known().displayName} />}
			</Show>
		</header>
	);
}

function Section(props: { title: string; class: string; children: JSX.Element }) {
	return (
		<section class={props.class} aria-label={props.title}>
			{props.children}
		</section>
	);
}

/** What was asked and what came of it, between the apps and the field, until it is put away. */
function Talk() {
	return (
		<Show when={conversation.turns.length > 0}>
			<section class="launcher-talk" aria-label="Assistant">
				<button
					type="button"
					class="button button--quiet button--icon button--small launcher-talk__close"
					aria-label="Close conversation"
					title="Close conversation"
					onClick={() => conversation.clear()}
				>
					<CloseIcon size={18} />
				</button>
				<TranscriptView />
			</section>
		</Show>
	);
}

/** The Openware app's one screen: the apps on the computer, those to add, and the assistant. */
export function Launcher() {
	const apps = () => library.state()?.apps ?? [];
	const mine = () => apps().filter(onComputer);
	const offered = () => apps().filter((app) => !onComputer(app));
	const credits = () => account.state().credits;
	return (
		<div class="launcher">
			<Bar />
			<UpdateNotice />
			<main id="content" class="launcher__apps">
				<Show when={mine().length > 0}>
					<Section title="Your apps" class="dock">
						<ul class="dock__list">
							<For each={mine()}>{(app) => <DockApp app={app} />}</For>
						</ul>
					</Section>
				</Show>
				<Show when={offered().length > 0}>
					<Section title="More apps" class="offers">
						<h2 class="offers__title">
							{mine().length > 0 ? "Not installed" : "Choose an app to install"}
						</h2>
						<ul class="offers__list">
							<For each={offered()}>{(app) => <OfferedApp app={app} />}</For>
						</ul>
					</Section>
				</Show>
				<Show when={library.state()?.problem}>
					{(problem) => (
						<p class="launcher__offline">
							{problem()} Installed apps still open.{" "}
							<button type="button" class="auth__link" onClick={() => void library.refresh()}>
								Try again
							</button>
						</p>
					)}
				</Show>
			</main>
			<Talk />
			<footer class="launcher__ask">
				<Composer placeholder="Say what to make, and the right app opens and makes it" autofocus />
				<Show when={credits()}>
					{(left) => (
						<p class="launcher__credits">
							{left().left} of {left().limit} credits left this month
						</p>
					)}
				</Show>
			</footer>
		</div>
	);
}
