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
	PasskeySignUpView,
	RecoverView,
	ResetView,
	SignInView,
	SignUpView,
	VerifyView,
	type ViewProps,
} from "./sign-in-views.tsx";

export { FormError } from "./sign-in-parts.tsx";

/** A passkey prompt that was closed, or gave way to a newer one, is not a failure. */
const QUIET = new Set(["NotAllowedError", "AbortError"]);

/** A message for a failed sign-in step; a cancelled passkey prompt needs none. */
export function failureMessage(error: unknown): string | null {
	if (error instanceof ApiError) return error.message;
	// Read by its fields: a DOMException is not an Error in every environment.
	const { name, message } = (error ?? {}) as { name?: unknown; message?: unknown };
	if (typeof name === "string" && QUIET.has(name)) return null;
	return typeof message === "string" && message !== "" ? message : "Something went wrong";
}

const TITLES: Record<AuthView, string> = {
	"sign-in": "Sign in to Openware",
	"sign-up": "Create your account",
	passkey: "Create an account with a passkey",
	verify: "Check your email",
	recover: "Use a recovery code",
	reset: "Reset your password",
	"new-password": "Set a new password",
};

export interface SignInProps {
	/** The view to start on. */
	view?: AuthView;
	/** Ids of the title and the text under it, for a dialog that is named by them. */
	titleId?: string;
	leadId?: string;
	/** Runs once somebody is signed in, by any way but a new passkey account. */
	onSignedIn?: () => void;
	/** Runs with a new passkey account's recovery codes, which are shown once. */
	onSignedUp: (codes: string[]) => void;
}

/** The line under a view's title. */
function leadFor(view: AuthView, email: string, others: boolean): string {
	switch (view) {
		case "sign-in":
			return others
				? "Welcome back. Choose how to sign in."
				: "Use the passkey saved on this device, your phone or a security key.";
		case "sign-up":
			return "A free account keeps 1 GB of files in the cloud and opens them on any device.";
		case "passkey":
			return "A passkey signs you in with your fingerprint, face or screen lock, so there is no password or email address.";
		case "verify":
			return `Enter the 6-digit code sent to ${email}. It works for 10 minutes.`;
		case "recover":
			return "Each recovery code signs you in once. Add a new passkey afterwards.";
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
	const [prompt, setPrompt] = createSignal("");
	const [notice, setNotice] = createSignal("");
	const busy = () => running() !== null;

	// The buttons only look disabled while a step runs: a disabled button would drop keyboard focus,
	// and a cancelled passkey prompt has to leave it where it was.
	const run: ViewProps["run"] = async (action, step = {}) => {
		if (busy()) return;
		const from = view();
		setRunning(step.name ?? "form");
		setFailed(null);
		setNotice("");
		setPrompt(step.prompt ?? "");
		try {
			await action();
		} catch (error) {
			const message = failureMessage(error);
			const code = error instanceof ApiError ? error.code : "";
			setFailed(message === null ? null : { view: from, message, code });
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
	const status = () => ({ hidden: busy() || notice() === "", text: busy() ? prompt() : notice() });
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
	const supported = account.passkeysSupported();
	const methods = () => ({ ...account.methods(), passkey: supported });
	const others = () => methods().email || methods().google;
	// Without email, an account is created with a passkey, so that view stands in for "sign-up".
	const shown = (): AuthView => (view() === "sign-up" && !methods().email ? "passkey" : view());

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
		methods: methods(),
		onSignedIn: signedIn,
	});
	const lead = () => leadFor(shown(), fields.email.trim(), others());
	const unsupported = () =>
		!supported && (shown() === "passkey" || (shown() === "sign-in" && !others()));
	// The passkey view that stands in for "sign-up" keeps that view's title.
	const title = () => TITLES[view()];
	return { shown, title, viewProps, status: steps.status, lead, unsupported };
}

/**
 * Signed out: one panel that signs in with Google, a passkey or a password, creates an account,
 * resets a password or takes a recovery code. It offers the ways the accounts service is set up
 * for; passkeys always are. The Account page shows it in place and the sign-in dialog shows it
 * over any other page.
 */
export function SignIn(props: SignInProps) {
	let element: HTMLDivElement | undefined;
	const panel = createPanel(props, () => element);
	return (
		<div ref={element} class="auth" data-view={panel.shown()}>
			<span class="auth__mark">
				<Logo size={40} />
			</span>
			<h2 id={props.titleId ?? "auth-title"} class="auth__title">
				{panel.title()}
			</h2>
			<p id={props.leadId ?? "auth-lead"} class="auth__lead">
				{panel.lead()}
			</p>
			<Show when={panel.unsupported()}>
				<p class="notice notice--warning">
					This browser does not support passkeys. Use a current browser, or sign in with a recovery
					code.
				</p>
			</Show>
			<Switch>
				<Match when={panel.shown() === "sign-in"}>
					<SignInView {...panel.viewProps()} />
				</Match>
				<Match when={panel.shown() === "sign-up"}>
					<SignUpView {...panel.viewProps()} />
				</Match>
				<Match when={panel.shown() === "passkey"}>
					<PasskeySignUpView {...panel.viewProps()} onSignedUp={props.onSignedUp} />
				</Match>
				<Match when={panel.shown() === "verify"}>
					<VerifyView {...panel.viewProps()} />
				</Match>
				<Match when={panel.shown() === "recover"}>
					<RecoverView {...panel.viewProps()} />
				</Match>
				<Match when={panel.shown() === "reset"}>
					<ResetView {...panel.viewProps()} />
				</Match>
				<Match when={panel.shown() === "new-password"}>
					<NewPasswordView {...panel.viewProps()} />
				</Match>
			</Switch>
			<p class={panel.status().hidden ? "auth__status" : "auth__notice"} role="status">
				{panel.status().text}
			</p>
		</div>
	);
}
