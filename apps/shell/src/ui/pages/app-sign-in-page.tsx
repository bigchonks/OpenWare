import { createEffect, createMemo, createSignal, Match, on, onMount, Show, Switch } from "solid-js";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import {
	type AppSignInOutcome,
	type AppSignInRequest,
	appAddress,
	appSignIn,
	parseAppSignIn,
	type SignInTarget,
	signInTarget,
} from "../../services/app-sign-in.ts";
import { RecoveryCodes } from "../account/recovery-codes.tsx";
import { FormError, failureMessage, SignIn } from "../account/sign-in.tsx";
import { focusLost } from "../focus.ts";
import { DeviceIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { Loading } from "../loading.tsx";
import { Unavailable } from "./account-page.tsx";

/**
 * Asks whether the Openware app on `request.device`, or the desktop window of the app the request
 * names, may sign in to the account that is signed in.
 */
function Consent(props: { request: AppSignInRequest }) {
	const target = () => signInTarget(props.request.app);
	const [busy, setBusy] = createSignal(false);
	const [leaving, setLeaving] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const name = () => account.state().user?.displayName ?? "";
	// The buttons only look disabled while a step runs: a disabled button would drop keyboard focus.
	const run = async (step: () => Promise<void>) => {
		if (busy()) return;
		setBusy(true);
		setError(null);
		try {
			await step();
		} catch (failure) {
			setError(failureMessage(failure));
		} finally {
			setBusy(false);
		}
	};
	const approve = () =>
		run(async () => {
			const code = await appSignIn.approve(props.request);
			setLeaving(true);
			appSignIn.leave(appAddress(props.request, { code }));
		});
	const cancel = () => {
		if (busy()) return;
		setLeaving(true);
		appSignIn.leave(appAddress(props.request, { error: "cancelled" }));
	};
	return (
		<div class="card app-consent">
			<span class="icon-chip">
				<DeviceIcon size={18} />
			</span>
			<p id="app-consent-text" class="app-consent__text">
				{target().atStart} on <strong>{props.request.device}</strong> will be signed in as{" "}
				<strong>{name()}</strong>.
			</p>
			<p class="app-consent__note">
				Continue only if you started this from {target().inText} on this computer.
			</p>
			<FormError id="app-consent-error" message={error()} />
			<Show when={!leaving()} fallback={<Loading label={`Returning to ${target().inText}...`} />}>
				<div class="app-consent__buttons">
					<button
						type="button"
						class="button button--primary"
						aria-disabled={busy()}
						aria-describedby={error() === null ? "app-consent-text" : "app-consent-error"}
						onClick={approve}
					>
						<Show when={busy()}>
							<span class="spinner" aria-hidden="true" />
						</Show>
						Continue
					</button>
					<button
						type="button"
						class="button button--secondary"
						aria-disabled={busy()}
						onClick={cancel}
					>
						Cancel
					</button>
				</div>
				<p class="auth__switch">
					Not {name()}?{" "}
					<button type="button" class="auth__link" onClick={() => run(account.signOut)}>
						Use another account
					</button>
				</p>
			</Show>
		</div>
	);
}

/** A sign-in that cannot go on or has ended: what happened, and the way to the account. */
function Ended(props: { heading: string; text: string }) {
	return (
		<section class="page app-sign-in" aria-labelledby="app-sign-in-heading">
			<header class="page-header">
				<h1 id="app-sign-in-heading" tabindex="-1">
					{props.heading}
				</h1>
				<p class="lead">{props.text}</p>
			</header>
			<Link href="/account" class="button button--secondary">
				Go to your account
			</Link>
		</section>
	);
}

function Approval(props: { request: AppSignInRequest }) {
	const target = () => signInTarget(props.request.app);
	const [codes, setCodes] = createSignal<string[] | null>(null);
	const status = createMemo(() => account.state().status);
	let heading: HTMLHeadingElement | undefined;
	onMount(() => account.sync());
	// Signing in or out replaces the card that held the pressed button. The page heading then takes
	// focus, as on the Account page. New recovery codes take focus themselves.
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
			class="page app-sign-in"
			data-status={codes() === null ? status() : "codes"}
			aria-labelledby="app-sign-in-heading"
		>
			<header class="page-header">
				<h1 ref={heading} id="app-sign-in-heading" tabindex="-1">
					Sign in to {target().inText}
				</h1>
				<p class="lead" hidden={codes() !== null || status() !== "signed-out"}>
					Sign in to your Openware account first. {target().atStart} on {props.request.device} is
					signed in after that.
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
					<div class="card auth-card app-sign-in__panel">
						<SignIn onSignedUp={setCodes} />
					</div>
				</Match>
				<Match when={status() === "signed-in"}>
					<Consent request={props.request} />
				</Match>
			</Switch>
		</section>
	);
}

/**
 * Where the Openware app, or the desktop window of a browser app, sends the browser to sign in, at
 * /account/app. The page signs the user in if nobody is, asks whether the app may use the
 * account, and hands the answer to the app's listener on this computer. A link that is not the
 * app's leads nowhere.
 */
export function AppSignInPage() {
	const request = parseAppSignIn(router.search());
	const from = signInTarget(router.param("app")).inText;
	return (
		<Show
			when={request}
			fallback={
				<Ended heading="This sign-in link is not valid" text={`Start again from ${from}.`} />
			}
		>
			{(valid) => <Approval request={valid()} />}
		</Show>
	);
}

/** How a sign-in ended, in words. `target` is what was being signed in. */
function ending(
	outcome: AppSignInOutcome,
	target: SignInTarget,
): { heading: string; text: string } {
	switch (outcome) {
		case "done":
			return { heading: `${target.atStart} is signed in`, text: "You can close this tab." };
		case "cancelled":
			return { heading: "Sign-in was cancelled", text: "Nothing changed." };
		case "failed":
			return {
				heading: `${target.atStart} could not be signed in`,
				text: `Start again from ${target.inText}.`,
			};
		default:
			// A desktop window finishes the sign-in itself, once the browser has handed it the code.
			return {
				heading: "Go back to the app",
				text: "Return to the app's window to finish signing in. You can close this tab.",
			};
	}
}

/**
 * Where the Openware app or a desktop window sends the browser once it has the page's answer. An
 * address that names an app, as `?app=<id>`, is about that app's desktop window.
 */
export function AppSignInEndPage(props: { outcome: AppSignInOutcome }) {
	const shown = () => ending(props.outcome, signInTarget(router.param("app")));
	return <Ended heading={shown().heading} text={shown().text} />;
}
