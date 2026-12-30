import type { EnvironmentConfig } from "@openware/platform/environments";
import type { ShareRole } from "@openware/platform/live-messages";
import { requestOrigin } from "./config.ts";
import { type AccountsContext, currentUser, limited, type Route, signedIn } from "./context.ts";
import { sha256Hex } from "./crypto.ts";
import { HttpError, json, readJson, stringField } from "./http.ts";
import { OWNER } from "./live/rooms.ts";
import { emails, normalizeEmail } from "./mail.ts";
import type { WorkSessionRecord } from "./session-store.ts";
import {
	INVITATIONS_PER_DAY,
	type Owner,
	PEOPLE_LIMIT,
	PeopleLimitError,
} from "./sharing-store.ts";
import type { User } from "./store.ts";

/** The header that carries the token of a document's link. */
const LINK = "X-Share-Link";

/** Counts the opening of a document by its link, which needs no account, for each address. */
export async function limitLink(context: AccountsContext, request: Request): Promise<void> {
	const address = request.headers.get("CF-Connecting-IP");
	if (request.headers.has(LINK) && address !== null) await limited(context, `shared:${address}`);
}

const none = () => new HttpError(404, "NOT_FOUND", "No such document");
const refused = (message: string) => new HttpError(400, "INVALID_REQUEST", message);

/** A document as the person who asks for it may read it. */
export interface Readable {
	ownerId: string;
	session: WorkSessionRecord;
	/** Whose it is, unless it is the person's own, and what the person may do with it. */
	owner?: Owner;
	role: ShareRole;
}

/**
 * The document `id` when it is the person's own, or shared with their address or by the link the
 * request carries. A link needs no account.
 */
export async function readable(
	context: AccountsContext,
	request: Request,
	id: string,
	link = request.headers.get(LINK),
): Promise<Readable & { user: User | null }> {
	const user = await currentUser(context, request);
	if (user === null && link === null) throw new HttpError(401, "SIGNED_OUT", "Sign in first");
	const own = user === null ? null : await context.store.sessions.one(user.id, id);
	if (user !== null && own !== null) return { ownerId: user.id, session: own, role: "edit", user };
	const access = await context.store.sharing.access(id, { email: user?.email, link });
	if (access === null) throw none();
	const session = await context.store.sessions.one(access.ownerId, id);
	if (session === null) throw none();
	return { ...access, session, user };
}

async function answer(context: AccountsContext, user: User, id: string, more = {}) {
	const sharing = await context.store.sharing.of(user.id, id);
	if (sharing === null) throw none();
	return json(200, { ...sharing, ...more });
}

const read: Route = async (context, request, _origin, id) =>
	answer(context, await signedIn(context, request), id);

/** The person's own document that a request changes the sharing of, and what it asks for. */
async function changing(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	await limited(context, `sharing:${user.id}`);
	const body = await readJson(request);
	const session = await context.store.sessions.one(user.id, id);
	if (session === null) throw none();
	return { user, body, session };
}

function addressField(body: Record<string, unknown>): string {
	const email = normalizeEmail(stringField(body, "email", 254));
	if (email === null) throw refused("That is not an email address");
	return email;
}

function roleField(body: Record<string, unknown>, name: string): ShareRole {
	const role = body[name] ?? "view";
	if (role !== "view" && role !== "edit") throw refused("Say whether they can view or edit");
	return role;
}

/** Tells a person by email that a document is shared with them. Answers whether that worked. */
async function tell(
	context: AccountsContext,
	origin: EnvironmentConfig,
	to: { user: User; session: WorkSessionRecord; email: string; role: ShareRole },
): Promise<boolean> {
	if (context.mail === undefined) return false;
	const { user, session, email, role } = to;
	const address = `${origin.shell_origin}/t/${session.tool}?session=${session.id}&shared=invite`;
	const from = { name: user.displayName, email: user.email };
	const release = await context.currentRelease(origin.name).catch(() => null);
	const app = release?.tools.find(({ id }) => id === session.tool)?.name ?? "Openware";
	const about = { title: session.title, tool: session.tool, app, role };
	try {
		await context.mail(emails.shared(email, from, about, address));
		return true;
	} catch (error) {
		console.error("Invitation not sent:", error);
		return false;
	}
}

/** Lets an address open the document and emails it once. For one that can already, sets its role. */
const invite: Route = async (context, request, origin, id) => {
	const { user, body, session } = await changing(context, request, id);
	const email = addressField(body);
	const role = roleField(body, "role");
	if (email === user.email) throw refused("That is your own address");
	const people = (await context.store.sharing.of(user.id, id))?.people ?? [];
	const known = people.find((person) => person.email === email);
	if (
		known === undefined &&
		people.length < PEOPLE_LIMIT &&
		!(await context.store.sharing.countInvitation(user.id))
	)
		throw new HttpError(
			429,
			"RATE_LIMITED",
			`You can invite ${INVITATIONS_PER_DAY} people a day. Share the link instead`,
		);
	const added = await context.store.sharing
		.invite(user.id, id, email, role)
		.catch((error: unknown) => {
			if (error instanceof PeopleLimitError)
				throw refused(
					`A document can be shared with ${PEOPLE_LIMIT} people. Share the link instead`,
				);
			throw error;
		});
	if (known !== undefined && known.role !== role) await context.rooms?.accessChanged(id);
	const emailed = !added || (await tell(context, origin, { user, session, email, role }));
	return answer(context, user, id, { emailed });
};

const uninvite: Route = async (context, request, _origin, id) => {
	const { user, body } = await changing(context, request, id);
	await context.store.sharing.uninvite(user.id, id, addressField(body));
	await context.rooms?.accessChanged(id);
	return answer(context, user, id);
};

const setLink: Route = async (context, request, _origin, id) => {
	const { user, body } = await changing(context, request, id);
	if (!Object.hasOwn(body, "link")) throw refused("Say what the link lets people do");
	const role = body.link === null ? null : roleField(body, "link");
	const before = await context.store.sharing.of(user.id, id);
	await context.store.sharing.setLink(user.id, id, role);
	if (before?.link != null) await context.rooms?.accessChanged(id);
	return answer(context, user, id);
};

const withMe: Route = async (context, request) => {
	const user = await signedIn(context, request);
	return json(200, await context.store.sharing.withAddress(user.email));
};

const leave: Route = async (context, request, _origin, id) => {
	const user = await signedIn(context, request);
	if (!(await context.store.sharing.leave(user.email, id))) throw none();
	return json(204, null);
};

/** Joins the people who have a document open, over a WebSocket. */
const join: Route = async (context, request, _origin, id) => {
	const address = request.headers.get("CF-Connecting-IP");
	if (address !== null) await limited(context, `live:${address}`);
	const link = new URL(request.url).searchParams.get("shared");
	const { ownerId, role, user } = await readable(context, request, id, link);
	// A browser sends any site's page along with the cookie, so the page has to be the shell's.
	requestOrigin(context.config, request);
	if (context.rooms === undefined || request.headers.get("Upgrade") !== "websocket")
		throw new HttpError(404, "UNAVAILABLE", "Working together is not available");
	const person = user?.id ?? crypto.randomUUID();
	return context.rooms.join(request, id, {
		person: person === ownerId ? OWNER : (await sha256Hex(person)).slice(0, 12),
		name: user?.displayName ?? "Guest",
		role,
	});
};

export const SHARING_ROUTES: Record<string, Route> = {
	"GET /api/live/:id": join,
	"GET /api/sharing/:id": read,
	"POST /api/sharing/:id": invite,
	"DELETE /api/sharing/:id": uninvite,
	"PUT /api/sharing/:id": setLink,
	"GET /api/shared": withMe,
	"DELETE /api/shared/:id": leave,
};
