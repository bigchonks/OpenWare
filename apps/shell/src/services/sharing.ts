import type { ShareRole } from "@openware/platform/live-messages";
import { releases } from "../releases.ts";
import { account } from "./account.ts";
import { apiJson } from "./api.ts";
import { modalState } from "./modal.ts";
import { sessions } from "./sessions.ts";
import { openSignIn } from "./sign-in.ts";
import { SHELL } from "./source.ts";
import { toastState } from "./toasts.ts";
import type { Owner } from "./work-sessions.ts";

/** Who a document is shared with. */
export interface Sharing {
	/** The people invited, by address. */
	people: { email: string; role: ShareRole }[];
	/** The document's link, or null while it has none. */
	link: { token: string; role: ShareRole } | null;
}

/** A document another person shares with this one. */
export interface SharedDocument {
	id: string;
	tool: string;
	title: string;
	modifiedAt: number;
	owner: Owner;
}

const path = (id: string) => `/sharing/${encodeURIComponent(id)}`;

export const sharingApi = {
	read: (id: string) => apiJson<Sharing>("GET", path(id)),
	/** Invites a person or changes what they may do. `emailed` says whether they were told by email. */
	invite: (id: string, email: string, role: ShareRole) =>
		apiJson<Sharing & { emailed: boolean }>("POST", path(id), { email, role }),
	uninvite: (id: string, email: string) => apiJson<Sharing>("DELETE", path(id), { email }),
	/** Makes the link or says what it lets people do. Null ends it. */
	setLink: (id: string, link: ShareRole | null) => apiJson<Sharing>("PUT", path(id), { link }),
	withMe: () => apiJson<SharedDocument[]>("GET", "/shared"),
	leave: (id: string) => apiJson<null>("DELETE", `/shared/${encodeURIComponent(id)}`),
};

/** Whether people can work on an app's documents together, so that sharing can let them edit. */
export const canWorkTogether = (tool: string): boolean =>
	account.liveOn() && releases.find(tool)?.capabilities.includes("session.live") === true;

/** Opens the Share dialog for a document, which has to be in the account first. */
export async function openShare(document: {
	id: string;
	title: string;
	tool: string;
}): Promise<void> {
	if (!(await openSignIn())) return;
	if (!(await sessions.saveNow(document.id))) {
		const text = `${document.title} is not saved to your account yet, so it cannot be shared.`;
		toastState.show(SHELL, text, "error");
		return;
	}
	await modalState.open({ kind: "share", document });
}
