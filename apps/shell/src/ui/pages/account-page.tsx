import { createEffect, createMemo, For, Match, on, onMount, Switch } from "solid-js";
import { Dynamic } from "solid-js/web";
import { account } from "../../services/account.ts";
import { AccountDetails } from "../account/account-details.tsx";
import { SignIn } from "../account/sign-in.tsx";
import { focusLost } from "../focus.ts";
import { AlertIcon, AssistantIcon, CloudIcon, RefreshIcon, ShieldIcon } from "../icons.tsx";
import { Loading } from "../loading.tsx";

const LEADS = {
	"signed-in": "Your profile, credits, cloud storage and the ways you sign in.",
	"signed-out": "Keep files in the cloud and open them on any device.",
} as const;

const STORAGE = {
	icon: CloudIcon,
	title: "1 GB of cloud storage",
	detail: "Save files from any app and open them on any device.",
};

const BENEFITS = [
	STORAGE,
	{
		icon: AssistantIcon,
		title: "Credits for the assistant",
		detail: "Every month you get new credits to ask questions and have work done in the apps.",
	},
	{
		icon: ShieldIcon,
		title: "Your files stay yours",
		detail:
			"Signed out, your work stays in your browser. Signed in, it is saved to your account, encrypted.",
	},
];

/** What an account gives, beside the sign-in panel. */
function Benefits() {
	return (
		<ul class="auth-benefits">
			<For each={BENEFITS}>
				{(benefit) => (
					<li>
						<span class="icon-chip">
							<Dynamic component={benefit.icon} size={18} />
						</span>
						<span class="auth-benefits__text">
							<span class="auth-benefits__title">{benefit.title}</span>
							<span class="auth-benefits__detail">{benefit.detail}</span>
						</span>
					</li>
				)}
			</For>
		</ul>
	);
}

/** Shown in place of the account when the accounts service does not answer. */
export function Unavailable() {
	return (
		<div class="empty-state account-unavailable">
			<AlertIcon size={32} />
			<p class="empty-state__title" role="alert">
				Accounts are not available right now. Try again later.
			</p>
			<button type="button" class="button button--secondary" onClick={() => account.refresh()}>
				<RefreshIcon />
				Try again
			</button>
		</div>
	);
}

/** The Account page at /account. */
export function AccountPage() {
	const status = createMemo(() => account.state().status);
	const lead = () => {
		const current = status();
		return current === "signed-in" || current === "signed-out" ? LEADS[current] : undefined;
	};
	let heading: HTMLHeadingElement | undefined;
	onMount(() => account.sync());
	// Signing in or out replaces the card that held the pressed button. The page heading then takes
	// focus, as after a navigation, so the change is announced. The first answer about the account is
	// part of the page loading and moves nothing.
	createEffect(
		on(status, (_, before) => {
			if (before === undefined || before === "loading") return;
			requestAnimationFrame(() => {
				if (focusLost()) heading?.focus({ preventScroll: true });
			});
		}),
	);
	return (
		<section
			class="page account-page"
			data-status={status()}
			aria-labelledby="account-page-heading"
		>
			<header class="page-header">
				<h1 ref={heading} id="account-page-heading" tabindex="-1">
					Account
				</h1>
				<p class="lead" hidden={lead() === undefined}>
					{lead()}
				</p>
			</header>
			<Switch>
				<Match when={status() === "loading"}>
					<Loading label="Loading your account..." />
				</Match>
				<Match when={status() === "unavailable"}>
					<Unavailable />
				</Match>
				<Match when={status() === "signed-out"}>
					<div class="auth-layout">
						<div class="card auth-card">
							<SignIn />
						</div>
						<Benefits />
					</div>
				</Match>
				<Match when={status() === "signed-in"}>
					<AccountDetails />
				</Match>
			</Switch>
		</section>
	);
}
