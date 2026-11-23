import { createMemo, createSignal, type JSX, Show } from "solid-js";
import { releases, type ShellTool } from "../../releases.ts";
import { account } from "../../services/account.ts";
import { AppTile } from "../app-tile.tsx";
import { InfoIcon, MaximizeIcon, MinimizeIcon, UserIcon } from "../icons.tsx";
import { LanguageSwitch } from "../language-switch.tsx";
import { Link } from "../link.tsx";
import { Logo } from "../logo.tsx";
import { QuickSearchButton } from "../quick-search.tsx";

function AppTitle(props: { tool: ShellTool }) {
	return (
		<h1 class="workspace-bar__title">
			<AppTile name={props.tool.name} project={props.tool.project} size="small" />
			<span class="workspace-bar__name">{props.tool.name}</span>
		</h1>
	);
}

function FocusToggle(props: { pressed: boolean; onToggle: () => void }) {
	return (
		<button
			type="button"
			class="button button--quiet workspace-bar__focus"
			aria-pressed={props.pressed}
			title={props.pressed ? "Exit focus mode" : "Focus mode"}
			onClick={() => props.onToggle()}
		>
			<Show when={props.pressed} fallback={<MaximizeIcon />}>
				<MinimizeIcon />
			</Show>
			<span class="workspace-bar__label">Focus mode</span>
		</button>
	);
}

function AccountLink() {
	const label = () => (account.state().status === "signed-in" ? "Account" : "Sign in");
	return (
		<Link href="/account" class="button button--quiet" title={label()}>
			<UserIcon />
			<span class="workspace-bar__label">{label()}</span>
		</Link>
	);
}

/**
 * The app workspace: a compact app bar and the app below it, also while the app list loads or
 * fails. Focus mode collapses the bar to a slim strip that keeps the app name and the way out.
 * Narrow screens show the bar's actions as icons, so each carries its label as a tooltip.
 */
export function WorkspaceFrame(props: { id: string; children: JSX.Element }) {
	const [focusRequested, setFocus] = createSignal(false);
	const live = () => releases.find(props.id);
	// The last known entry, so the title keeps the app's name when a release turns the app off.
	const tool = createMemo<ShellTool | undefined>((last) => live() ?? last);
	// Focus mode and the Details link only make sense while the app is in the release.
	const focus = () => focusRequested() && live() !== undefined;

	return (
		<div class="workspace" data-focus={focus() ? "" : undefined}>
			<header class="workspace-bar">
				<Link href="/" class="workspace-bar__home" aria-label="Suite home">
					<Logo />
				</Link>
				<Show when={tool()}>{(app) => <AppTitle tool={app()} />}</Show>
				<div class="workspace-bar__actions">
					<Show when={live()}>
						{(app) => (
							<>
								<Link href={`/apps/${app().id}`} class="button button--quiet" title="Details">
									<InfoIcon />
									<span class="workspace-bar__label">Details</span>
								</Link>
								<FocusToggle pressed={focus()} onToggle={() => setFocus(!focus())} />
							</>
						)}
					</Show>
					<QuickSearchButton compact />
					<LanguageSwitch compact />
					<AccountLink />
				</div>
			</header>
			<main id="content" class="workspace__main">
				{props.children}
			</main>
		</div>
	);
}
