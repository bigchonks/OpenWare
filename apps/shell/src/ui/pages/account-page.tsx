import { createSignal, Match, onMount, Switch } from "solid-js";
import { account } from "../../services/account.ts";
import { AccountDetails } from "../account/account-details.tsx";
import { RecoveryCodes } from "../account/recovery-codes.tsx";
import { SignIn } from "../account/sign-in.tsx";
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
				<RefreshIcon size={16} />
				Try again
			</button>
		</div>
	);
}

/** The Account page at /account. */
export function AccountPage() {
	const [codes, setCodes] = createSignal<string[] | null>(null);
	const status = () => account.state().status;
	const lead = () => {
		const current = status();
		return current === "signed-in" || current === "signed-out" ? LEADS[current] : undefined;
	};
	onMount(() => account.refresh());
	return (
		<section class="page account-page" aria-labelledby="account-page-heading">
			<header class="page-header">
				<h1 id="account-page-heading">Account</h1>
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
