import { createEffect, createMemo, createSignal, Match, on, onMount, Switch } from "solid-js";
import { account } from "../../services/account.ts";
import { AccountDetails } from "../account/account-details.tsx";
import { RecoveryCodes } from "../account/recovery-codes.tsx";
import { SignIn } from "../account/sign-in.tsx";
import { focusLost } from "../focus.ts";
import { AlertIcon, RefreshIcon } from "../icons.tsx";
import { Loading } from "../loading.tsx";

const LEADS = {
	"signed-in": "Your profile, cloud storage and the ways you sign in.",
	"signed-out": "Sign in to keep files in the cloud and open them on any device.",
} as const;

function Unavailable() {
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
		<section class="page account-page" aria-labelledby="account-page-heading">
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
					<SignIn onSignedUp={setCodes} />
				</Match>
				<Match when={status() === "signed-in"}>
					<AccountDetails onNewCodes={setCodes} />
				</Match>
			</Switch>
		</section>
	);
}
