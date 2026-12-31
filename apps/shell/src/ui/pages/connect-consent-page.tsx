import { createResource, createSignal, Match, onMount, Show, Switch } from "solid-js";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import {
	agentApi,
	answerAddress,
	type ConnectRequest,
	parseConnect,
} from "../../services/agents/agent-api.ts";
import { agents } from "../../services/agents/agents.ts";
import { FormError, failureMessage, SignIn } from "../account/sign-in.tsx";
import { ConnectIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { Loading } from "../loading.tsx";
import { Unavailable } from "./account-page.tsx";

/** Asks whether the AI app may work in the person's open documents. */
function Consent(props: { request: ConnectRequest; name: string; site: string | null }) {
	const [busy, setBusy] = createSignal(false);
	const [leaving, setLeaving] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const person = () => account.state().user?.displayName ?? "";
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
	const allow = () =>
		run(async () => {
			const code = await agentApi.approve(props.request);
			// The pages that are open listen from now on, as the app gets its token without them.
			agents.changed();
			setLeaving(true);
			agentApi.leave(answerAddress(props.request, { code }));
		});
	const cancel = () => {
		if (busy()) return;
		setLeaving(true);
		agentApi.leave(answerAddress(props.request, { error: "access_denied" }));
	};
	return (
		<div class="card app-consent">
			<span class="icon-chip">
				<ConnectIcon size={18} />
			</span>
			<p id="connect-text" class="app-consent__text">
				<strong>{props.name}</strong> wants to read and change the documents you have open in
				Openware, and open others from the account of <strong>{person()}</strong>.
			</p>
			<p class="app-consent__note">
				{props.site === null
					? "Continue only if you started this from an AI app on this computer."
					: `Continue only if you started this. The answer goes to ${props.site}.`}{" "}
				You can stop or disconnect it at any time.
			</p>
			<FormError id="connect-error" message={error()} />
			<Show when={!leaving()} fallback={<Loading label={`Returning to ${props.name}...`} />}>
				<div class="app-consent__buttons">
					<button
						type="button"
						class="button button--primary"
						aria-disabled={busy()}
						aria-describedby={error() === null ? "connect-text" : "connect-error"}
						onClick={allow}
					>
						<Show when={busy()}>
							<span class="spinner" aria-hidden="true" />
						</Show>
						Allow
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
					Not {person()}?{" "}
					<button type="button" class="auth__link" onClick={() => run(account.signOut)}>
						Use another account
					</button>
				</p>
			</Show>
		</div>
	);
}

function NotValid() {
	return (
		<div class="card app-consent">
			<p class="app-consent__text">This link is not valid. Start again from your AI app.</p>
			<Link href="/connect" class="button button--secondary">
				How to connect
			</Link>
		</div>
	);
}

function Asked(props: { request: ConnectRequest }) {
	const [client] = createResource(() => agentApi.client(props.request).catch(() => null));
	return (
		<Show when={client() !== undefined} fallback={<Loading label="Looking who asks..." />}>
			<Show when={client()} fallback={<NotValid />}>
				{(found) => <Consent request={props.request} name={found().name} site={found().site} />}
			</Show>
		</Show>
	);
}

/**
 * Where an AI app sends the person to let it in, at /account/connect. The page signs them in if
 * nobody is, asks, and hands the answer to the app.
 */
export function ConnectConsentPage() {
	const request = parseConnect(router.search());
	const status = () => account.state().status;
	onMount(() => account.sync());
	return (
		<section class="page app-sign-in" aria-labelledby="connect-consent-heading">
			<header class="page-header">
				<h1 id="connect-consent-heading" tabindex="-1">
					Connect your AI
				</h1>
				<p class="lead" hidden={status() !== "signed-out"}>
					Sign in to your Openware account first.
				</p>
			</header>
			<Show when={request} fallback={<NotValid />}>
				{(valid) => (
					<Switch>
						<Match when={status() === "loading"}>
							<Loading label="Loading your account..." />
						</Match>
						<Match when={status() === "unavailable"}>
							<Unavailable />
						</Match>
						<Match when={status() === "signed-out"}>
							<div class="card auth-card app-sign-in__panel">
								<SignIn />
							</div>
						</Match>
						<Match when={status() === "signed-in"}>
							<Asked request={valid()} />
						</Match>
					</Switch>
				)}
			</Show>
		</section>
	);
}
