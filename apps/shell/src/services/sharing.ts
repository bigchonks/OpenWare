import { apiJson } from "./api.ts";
import { modalState } from "./modal.ts";
import { sessions } from "./sessions.ts";
import { openSignIn } from "./sign-in.ts";
import { SHELL } from "./source.ts";
import { toastState } from "./toasts.ts";
import type { Owner } from "./work-sessions.ts";

/** Who a document is shared with. */
export interface Sharing {
	/** The addresses invited. */
	people: string[];
	/** The token in the document's link, or null while it has none. */
	link: string | null;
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
	/** `emailed` says whether the person was told by email. */
	invite: (id: string, email: string) =>
		apiJson<Sharing & { emailed: boolean }>("POST", path(id), { email }),
	uninvite: (id: string, email: string) => apiJson<Sharing>("DELETE", path(id), { email }),
	setLink: (id: string, link: boolean) => apiJson<Sharing>("PUT", path(id), { link }),
	withMe: () => apiJson<SharedDocument[]>("GET", "/shared"),
	leave: (id: string) => apiJson<null>("DELETE", `/shared/${encodeURIComponent(id)}`),
};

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
	await sessions.refresh();
}
