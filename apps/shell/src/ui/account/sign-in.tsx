import { createEffect, createSignal, Match, on, Show, Switch } from "solid-js";
import { createStore } from "solid-js/store";
import { account } from "../../services/account.ts";
import { ApiError } from "../../services/api.ts";
import type { AuthView } from "../../services/modal.ts";
import { Logo } from "../logo.tsx";
import {
	type Failure,
	type Fields,
	NewPasswordView,
	ResetView,
	SignInView,
	SignUpView,
	VerifyView,
	type ViewProps,
} from "./sign-in-views.tsx";

export { FormError } from "./sign-in-parts.tsx";

/** A message for a failed sign-in step. */
export function failureMessage(error: unknown): string {
	return error instanceof Error && error.message !== "" ? error.message : "Something went wrong";
}

const TITLES: Record<AuthView, string> = {
	"sign-in": "Sign in to Openware",
	"sign-up": "Create your account",
	verify: "Check your email",
	reset: "Reset your password",
	"new-password": "Set a new password",
};

export interface SignInProps {
	/** The view to start on. */
	view?: AuthView;
	/** Ids of the title and the text under it, for a dialog that is named by them. */
	titleId?: string;
	leadId?: string;
	/** Runs once somebody is signed in. */
	onSignedIn?: () => void;
}

/** The line under a view's title. */
function leadFor(view: AuthView, email: string): string {
	switch (view) {
		case "sign-in":
			return "Welcome back. Choose how to sign in.";
		case "sign-up":
			return "A free account has credits for the assistant every month and 1 GB of files in the cloud.";
		case "verify":
			return `Enter the 6-digit code sent to ${email}. It works for 10 minutes.`;
		case "reset":
			return "Enter your account's email address to get a code that sets a new password.";
		default:
			return `If ${email} has an account, a 6-digit code is on its way. Enter it with a new password.`;
	}
}

/** The views between which a typed password is carried: a new account's, while its code is out. */
const KEEPS_PASSWORD = new Set<AuthView>(["sign-up", "verify"]);
const DEFER = { defer: true } as const;

/** Runs the panel's steps one at a time and keeps how the last one failed, for the view it ran in. */
function createSteps(view: () => AuthView) {
	const [running, setRunning] = createSignal<string | null>(null);
	const [failed, setFailed] = createSignal<Failure | null>(null);
	const [notice, setNotice] = createSignal("");
	const busy = () => running() !== null;

	// The buttons only look disabled while a step runs: a disabled button would drop keyboard focus.
	const run: ViewProps["run"] = async (action, step = {}) => {
		if (busy()) return;
		const from = view();
		setRunning(step.name ?? "form");
		setFailed(null);
		setNotice("");
		try {
			await action();
		} catch (error) {
			const code = error instanceof ApiError ? error.code : "";
			setFailed({ view: from, message: failureMessage(error), code });
		} finally {
			setRunning(null);
		}
	};
	/** Shows a message, or with none only ends what the panel was saying. */
	const fail = (message: string) => {
		setNotice("");
		setFailed(message === "" ? null : { view: view(), message, code: "" });
	};
	const failure = () => (failed()?.view === view() ? failed() : null);
	const status = () => ({ hidden: busy() || notice() === "", text: busy() ? "" : notice() });
	return { running, busy, run, fail, failure, status, say: setNotice };
}

/** The panel's state: the view on screen, what its fields hold and the steps it runs. */
function createPanel(props: SignInProps, panel: () => HTMLElement | undefined) {
	const [view, setView] = createSignal<AuthView>(props.view ?? "sign-in");
	const [fields, setFields] = createStore<Fields>({
		name: "",
		email: "",
		password: "",
		code: "",
		codeId: "",
	});
	const steps = createSteps(view);
	// The control that changes the view goes away with it, so the new view's first control takes
	// focus. A password does not stay in a field the user has left.
	const show = (next: AuthView) => {
		const carried = KEEPS_PASSWORD.has(view()) && KEEPS_PASSWORD.has(next);
		setFields({ code: "", ...(carried ? {} : { password: "" }) });
		steps.fail("");
		setView(next);
		queueMicrotask(() => panel()?.querySelector<HTMLElement>("[data-autofocus]")?.focus());
	};
	const signedIn = () => props.onSignedIn?.();

	// A sign-in with Google ends in its own window, which reports back through the account service.
	// A cancelled one reports no message: it ends the wait and says nothing.
	const status = () => account.state().status;
	createEffect(on(status, (now) => now === "signed-in" && !steps.busy() && signedIn(), DEFER));
	createEffect(
		on(account.googleFailure, (problem) => problem && steps.fail(problem.message), DEFER),
	);

	const viewProps = (): ViewProps => ({
		busy: steps.busy(),
		running: steps.running(),
		failure: steps.failure(),
		fields,
		set: (field, value) => setFields(field, value),
		// A step moves on to its next view itself; the user waits for the step first.
		show: (next) => {
			if (!steps.busy() || next === "verify" || next === "new-password") show(next);
		},
		run: steps.run,
		say: steps.say,
		methods: account.methods(),
		onSignedIn: signedIn,
	});
	const lead = () => leadFor(view(), fields.email.trim());
	return { view, viewProps, status: steps.status, lead };
}

/**
 * Signed out: one panel that signs in with Google or a password, creates an account or resets a
 * password. It offers the ways the accounts service is set up for. The Account page shows it in
 * place and the sign-in dialog shows it over any other page.
 */
export function SignIn(props: SignInProps) {
	let element: HTMLDivElement | undefined;
	const panel = createPanel(props, () => element);
	/** Why nobody can sign in here, if so. */
	const closed = () => {
		const { status } = account.state();
		const { email, google } = account.methods();
		if (email || google || status === "loading") return undefined;
		return status === "unavailable"
			? "Accounts are not available right now. Try again later."
			: "Signing in is not set up on this site yet.";
	};
	return (
		<div ref={element} class="auth" data-view={panel.view()}>
			<span class="auth__mark">
				<Logo size={40} />
			</span>
			<h2 id={props.titleId ?? "auth-title"} class="auth__title">
				{TITLES[panel.view()]}
			</h2>
			<p id={props.leadId ?? "auth-lead"} class="auth__lead">
				{panel.lead()}
			</p>
			<Show when={closed()}>{(why) => <p class="notice notice--warning">{why()}</p>}</Show>
			<Switch>
				<Match when={panel.view() === "sign-in"}>
					<SignInView {...panel.viewProps()} />
				</Match>
				<Match when={panel.view() === "sign-up"}>
					<SignUpView {...panel.viewProps()} />
				</Match>
				<Match when={panel.view() === "verify"}>
					<VerifyView {...panel.viewProps()} />
				</Match>
				<Match when={panel.view() === "reset"}>
					<ResetView {...panel.viewProps()} />
				</Match>
				<Match when={panel.view() === "new-password"}>
					<NewPasswordView {...panel.viewProps()} />
				</Match>
			</Switch>
			<p class={panel.status().hidden ? "auth__status" : "auth__notice"} role="status">
				{panel.status().text}
			</p>
		</div>
	);
}
