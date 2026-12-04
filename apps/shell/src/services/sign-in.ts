import { account } from "./account.ts";
import { desktopWindow } from "./desktop-window.ts";
import { type AuthView, modalState } from "./modal.ts";
import { SHELL } from "./source.ts";
import { toastState } from "./toasts.ts";
import { windowSignIn } from "./window-sign-in.ts";

/**
 * Opens the sign-in dialog over the current page, so signing in never leaves it or an open app.
 * A desktop window signs in through the system browser instead. Answers whether somebody is
 * signed in afterwards.
 */
export async function openSignIn(view: AuthView = "sign-in"): Promise<boolean> {
	if (account.state().status === "signed-in") return true;
	const signedIn =
		desktopWindow() === null
			? await modalState.open({ kind: "sign-in", view })
			: await windowSignIn.start();
	const name = account.state().user?.displayName;
	if (signedIn && name !== undefined) toastState.show(SHELL, `Signed in as ${name}`, "success");
	return signedIn;
}

/** Signs out from any page and says so, since the page itself may show no change. */
export async function signOut(): Promise<void> {
	try {
		await account.signOut();
		toastState.show(SHELL, "Signed out");
	} catch {
		toastState.show(SHELL, "Could not sign out. Try again", "error");
	}
}
