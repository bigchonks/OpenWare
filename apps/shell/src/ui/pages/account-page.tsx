import { createEffect, createMemo, createSignal, For, Match, on, onMount, Switch } from "solid-js";
import { Dynamic } from "solid-js/web";
import { account } from "../../services/account.ts";
import { AccountDetails } from "../account/account-details.tsx";
import { RecoveryCodes } from "../account/recovery-codes.tsx";
import { SignIn } from "../account/sign-in.tsx";
import { focusLost } from "../focus.ts";
import { AlertIcon, CloudIcon, KeyIcon, RefreshIcon, ShieldIcon } from "../icons.tsx";
import { Loading } from "../loading.tsx";

const LEADS = {
	"signed-in": "Your profile, cloud storage and the ways you sign in.",
	"signed-out": "Keep files in the cloud and open them on any device.",
} as const;

const STORAGE = {
	icon: CloudIcon,
	title: "1 GB of cloud storage",
	detail: "Save files from any app and open them on any device.",
};

/** How to sign in, in words, for the ways the accounts service offers beside passkeys. */
function waysToSignIn(methods: { email: boolean; google: boolean }): string {
	if (methods.email && methods.google)
		return "Use Google, an email address and a password, or a passkey.";
	return methods.google
		? "Use Google or a passkey."
		: "Use an email address and a password, or a passkey.";
}

/** What an account gives. Where passkeys are the only way to sign in, it says what that spares. */
function benefits(methods: { email: boolean; google: boolean }) {
	if (!methods.email && !methods.google)
		return [
			STORAGE,
			{
				icon: KeyIcon,
				title: "No password",
				detail: "A passkey signs you in with your fingerprint, face or screen lock.",
			},
			{
				icon: ShieldIcon,
				title: "No email address",
				detail: "An account holds the name you choose. It asks for no contact details.",
			},
		];
	return [
		STORAGE,
		{
			icon: KeyIcon,
			title: "Sign in your way",
			detail: `${waysToSignIn(methods)} They all open the same account.`,
		},
		{
			icon: ShieldIcon,
			title: "Your files stay yours",
			detail: "Files stay in your browser until you save them to the cloud.",
		},
	];
}

/** What an account gives, beside the sign-in panel. */
function Benefits() {
	return (
		<ul class="auth-benefits">
			<For each={benefits(account.methods())}>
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
	const [codes, setCodes] = createSignal<string[] | null>(null);
	const status = createMemo(() => account.state().status);
	const lead = () => {
		const current = status();
		return current === "signed-in" || current === "signed-out" ? LEADS[current] : undefined;
	};
	let heading: HTMLHeadingElement | undefined;
	onMount(() => account.sync());
	// Signing in or out, or putting the recovery codes away, replaces the card that held the pressed
	// button. The page heading then takes focus, as after a navigation, so the change is announced.
	// The first answer about the account is part of the page loading and moves nothing, and new
	// recovery codes take focus themselves.
	createEffect(
		on([status, codes], (_, before) => {
			if (before === undefined || before[0] === "loading") return;
			requestAnimationFrame(() => {
				if (focusLost() && codes() === null) heading?.focus({ preventScroll: true });
			});
		}),
	);
	return (
		<section
			class="page account-page"
			data-status={codes() === null ? status() : "codes"}
			aria-labelledby="account-page-heading"
		>
			<header class="page-header">
				<h1 ref={heading} id="account-page-heading" tabindex="-1">
					Account
				</h1>
				<p class="lead" hidden={codes() !== null || lead() === undefined}>
					{lead()}
				</p>
			</header>
			<Switch>
				<Match when={codes()}>
					{(fresh) => <RecoveryCodes codes={fresh()} onDone={() => setCodes(null)} />}
				</Match>
				<Match when={status() === "loading"}>
					<Loading label="Loading your account..." />
				</Match>
				<Match when={status() === "unavailable"}>
					<Unavailable />
				</Match>
				<Match when={status() === "signed-out"}>
					<div class="auth-layout">
						<div class="card auth-card">
							<SignIn onSignedUp={setCodes} />
						</div>
						<Benefits />
					</div>
				</Match>
				<Match when={status() === "signed-in"}>
					<AccountDetails onNewCodes={setCodes} />
				</Match>
			</Switch>
		</section>
	);
}
