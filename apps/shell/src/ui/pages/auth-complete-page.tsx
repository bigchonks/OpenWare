import { createSignal, onMount, Show } from "solid-js";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { Link } from "../link.tsx";
import { Loading } from "../loading.tsx";

/** What to tell the user for each way a sign-in with Google ends without one. Null says nothing. */
const FAILURES: Record<string, string | null> = {
	cancelled: null,
	expired: "The sign-in took too long or was started in another window. Try again",
	failed: "The sign-in with Google did not complete. Try again",
	unverified: "Google has not verified that email address",
	taken: "That Google account is connected to another Openware account",
	other: "Your account is connected to a different Google account",
	"signed-out": "Sign in before connecting Google",
};

/** A path on the shell; anything else, such as an address on another site, becomes the home page. */
function shellPath(value: string | null): string {
	return value !== null && /^\/(?![/\\])/.test(value) ? value : "/";
}

/**
 * Where a sign-in with Google ends, at /auth/complete. In the window that was opened for it, the
 * page tells the tab that opened it how it went and closes. When the tab itself went to Google, the
 * page goes back to where the user was.
 */
export function AuthCompletePage() {
	const error = router.param("error");
	const inWindow = router.param("mode") === "popup";
	const connecting = router.param("intent") === "connect";
	const back = shellPath(router.param("return"));
	const known = error !== null && Object.hasOwn(FAILURES, error);
	const message = error === null ? null : ((known ? FAILURES[error] : FAILURES.failed) ?? null);
	const failed = error !== null && error !== "cancelled";
	// A window the browser does not let the page close stays open with a way on.
	const [stayed, setStayed] = createSignal(false);

	onMount(async () => {
		account.finishGoogle(error === null ? null : (message ?? ""));
		if (inWindow) {
			window.close();
			setStayed(true);
			return;
		}
		await account.refresh();
		const name = account.state().user?.displayName;
		if (message !== null) toastState.show(SHELL, message, "error");
		else if (error === null && connecting) toastState.show(SHELL, "Google connected", "success");
		else if (error === null && name !== undefined)
			toastState.show(SHELL, `Signed in as ${name}`, "success");
		router.replace(back);
	});

	const heading = () => {
		if (failed) return "The sign-in did not complete";
		if (error !== null) return "The sign-in was cancelled";
		return connecting ? "Google is connected" : "You are signed in";
	};

	return (
		<section class="page auth-complete" aria-labelledby="auth-complete-heading">
			<Show when={stayed()} fallback={<Loading label="Signing in..." />}>
				<header class="page-header">
					<h1 id="auth-complete-heading" tabindex="-1">
						{heading()}
					</h1>
					<p class="lead">{message ?? "You can close this window."}</p>
				</header>
				<Link href={back} class="button button--primary">
					Continue to Openware
				</Link>
			</Show>
		</section>
	);
}
