import { type Component, createSignal, type JSX, onCleanup, onMount, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { account } from "../../services/account.ts";
import { conversation } from "../../services/assistant/conversation.ts";
import { library } from "../../services/library.ts";
import { modalState } from "../../services/modal.ts";
import { openSignIn, signOut } from "../../services/sign-in.ts";
import { openOutside } from "../../services/window-program.ts";
import { CreditsAvatar, creditsTitle } from "../account/credits-ring.tsx";
import { dismissOn } from "../dismiss.ts";
import { UpdateNotice } from "../frame/workspace-frame.tsx";
import { AppsIcon, HomeIcon, type IconProps, SettingsIcon, UserIcon } from "../icons.tsx";
import { Logo } from "../logo.tsx";
import { AppsScreen, SEARCH_ID } from "./apps.tsx";
import { HomeScreen } from "./home.tsx";
import { Menu } from "./menu.tsx";

type Screen = "home" | "apps";

function RailButton(props: {
	label: string;
	icon: Component<IconProps>;
	current?: boolean;
	run: () => void;
	children?: JSX.Element;
}) {
	return (
		<button
			type="button"
			class="rail__button"
			aria-label={props.label}
			title={props.label}
			aria-current={props.current === true ? "page" : undefined}
			onClick={() => props.run()}
		>
			<Dynamic component={props.icon} size={22} />
			{props.children}
		</button>
	);
}

/** The person's initials and credits, which open what concerns their account. */
function AccountButton(props: { name: string }) {
	const [open, setOpen] = createSignal(false);
	let root: HTMLDivElement | undefined;
	let toggle: HTMLButtonElement | undefined;
	const title = () => {
		const credits = account.state().credits;
		return credits === null ? props.name : `${props.name}\n${creditsTitle(credits)}`;
	};
	dismissOn(open, () => setOpen(false), { root: () => root, toggle: () => toggle });
	return (
		<div ref={root} class="rail__account">
			<button
				ref={toggle}
				type="button"
				class="rail__button"
				aria-label={`Account of ${props.name}`}
				title={title()}
				aria-haspopup="menu"
				aria-expanded={open()}
				onClick={() => setOpen(!open())}
			>
				<CreditsAvatar name={props.name} />
			</button>
			<Show when={open()}>
				<Menu
					label="Account"
					class="launcher-menu--account"
					close={() => setOpen(false)}
					items={[
						{ label: "Manage account", run: () => void openOutside("/account") },
						{ label: "Sign out", run: () => void signOut() },
					]}
				/>
			</Show>
		</div>
	);
}

function Rail(props: { screen: Screen; show: (screen: Screen) => void }) {
	const updates = () => library.outdated().length;
	return (
		<nav class="rail" aria-label="Main">
			<Logo size={30} />
			<RailButton
				label="Home"
				icon={HomeIcon}
				current={props.screen === "home"}
				run={() => props.show("home")}
			>
				<Show when={props.screen !== "home" && conversation.working()}>
					<span class="rail__mark">
						<span class="visually-hidden">The assistant is at work</span>
					</span>
				</Show>
			</RailButton>
			<RailButton
				label={updates() > 0 ? `Apps, ${updates()} to update` : "Apps"}
				icon={AppsIcon}
				current={props.screen === "apps"}
				run={() => props.show("apps")}
			>
				<Show when={updates() > 0}>
					<span class="rail__count">{updates()}</span>
				</Show>
			</RailButton>
			<span class="rail__space" />
			<RailButton
				label="Preferences"
				icon={SettingsIcon}
				run={() => void modalState.open({ kind: "window-about" })}
			/>
			<Show
				when={account.state().user}
				fallback={<RailButton label="Sign in" icon={UserIcon} run={() => void openSignIn()} />}
			>
				{(user) => <AccountButton name={user().displayName} />}
			</Show>
		</nav>
	);
}

/** Where the person goes on: a question that waits for them, else the screen's field. */
const FOCUS: Record<Screen, string> = {
	home: ".assistant-question button, .composer__field",
	apps: `#${SEARCH_ID}`,
};

/** The Openware app: Home with the assistant and the installed apps, and Apps with all of them. */
export function Launcher() {
	const [screen, setScreen] = createSignal<Screen>("home");
	let main: HTMLElement | undefined;
	function show(next: Screen): void {
		setScreen(next);
		main?.querySelector<HTMLElement>(FOCUS[next])?.focus({ preventScroll: true });
	}
	const findApps = (event: KeyboardEvent) => {
		if (event.key.toLowerCase() !== "f" || !(event.ctrlKey || event.metaKey)) return;
		if (document.querySelector("dialog[open]") !== null) return;
		event.preventDefault();
		show("apps");
	};
	onMount(() => document.addEventListener("keydown", findApps));
	onCleanup(() => document.removeEventListener("keydown", findApps));
	// Both screens stay in the page, so each keeps its place while the other shows.
	return (
		<div class="launcher">
			<Rail screen={screen()} show={show} />
			<UpdateNotice />
			<main ref={main} id="content" class="launcher__main">
				<div class="launcher__screen" hidden={screen() !== "home"}>
					<HomeScreen showApps={() => show("apps")} />
				</div>
				<div class="launcher__screen" hidden={screen() !== "apps"}>
					<AppsScreen />
				</div>
			</main>
		</div>
	);
}
