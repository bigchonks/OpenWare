import type { ShareRole } from "@openware/platform/live-messages";
import type { Sql } from "postgres";
import { newToken } from "./crypto.ts";
import { UUID } from "./database.ts";
import type { Locked } from "./folder-store.ts";

/** People one document can be shared with by address. */
export const PEOPLE_LIMIT = 100;
/** Invitations one account can send in a day. */
export const INVITATIONS_PER_DAY = 50;
/** Documents shared with a person that their list holds, the last changed first. */
const LISTED = 500;

/** Who a document is shared with. */
export interface Sharing {
	/** The people invited, in the order they were. */
	people: { email: string; role: ShareRole }[];
	/** The document's link, or null while it has none. */
	link: { token: string; role: ShareRole } | null;
}

/** What someone other than the owner may do with a document. */
export interface Access {
	ownerId: string;
	owner: Owner;
	role: ShareRole;
}

/** The person a shared document belongs to, as the people it is shared with see them. */
export interface Owner {
	name: string;
	/** Left out for someone who came by the link. */
	email?: string;
}

export interface SharedDocument {
	id: string;
	tool: string;
	title: string;
	modifiedAt: number;
	owner: Owner;
}

const toRole = (role: unknown): ShareRole => (role === "edit" ? "edit" : "view");

const toPeople = (row: Record<string, unknown>): Sharing["people"] =>
	(row.people as string[]).map((email, index) => ({
		email: String(email),
		role: toRole((row.roles as string[])[index]),
	}));

/** A document that is already shared with as many people as it can be. */
export class PeopleLimitError extends Error {}

/** Who documents are shared with, and what is shared with a person. */
export class SharingStore {
	private readonly sql: Sql;
	private readonly locked: Locked;

	constructor(sql: Sql, locked: Locked) {
		this.sql = sql;
		this.locked = locked;
	}

	/** Who the user's document is shared with, or null when they have no such document. */
	async of(userId: string, id: string): Promise<Sharing | null> {
		if (!UUID.test(id)) return null;
		const [row] = await this.sql`
			SELECT token, session_links.role, ${this.invited()}
			FROM work_sessions LEFT JOIN session_links ON session_id = work_sessions.id
			WHERE work_sessions.id = ${id} AND user_id = ${userId}`;
		if (row === undefined) return null;
		return {
			people: toPeople(row),
			link: row.token === null ? null : { token: String(row.token), role: toRole(row.role) },
		};
	}

	/** The addresses invited to a work session and their roles, in the same order. */
	private invited() {
		return this.sql`
			ARRAY(SELECT email FROM session_invites
				WHERE session_id = work_sessions.id ORDER BY created_at, email) AS people,
			ARRAY(SELECT role FROM session_invites
				WHERE session_id = work_sessions.id ORDER BY created_at, email) AS roles`;
	}

	/** Whether anyone but the owner can open a work session. */
	async isShared(id: string): Promise<boolean> {
		const [row] = await this.sql`
			SELECT EXISTS (SELECT 1 FROM session_links WHERE session_id = ${id})
				OR EXISTS (SELECT 1 FROM session_invites WHERE session_id = ${id}) AS shared`;
		return row?.shared === true;
	}

	/** Lets an address open the user's document. Answers whether it could not before. */
	invite(userId: string, id: string, email: string, role: ShareRole): Promise<boolean> {
		return this.locked(userId, async (tx) => {
			const people = await tx`
				SELECT email FROM session_invites JOIN work_sessions ON work_sessions.id = session_id
				WHERE session_id = ${id} AND user_id = ${userId}`;
			const known = people.some((person) => person.email === email);
			if (!known && people.length >= PEOPLE_LIMIT) throw new PeopleLimitError();
			await tx`
				INSERT INTO session_invites (session_id, email, role)
				SELECT id, ${email}, ${role} FROM work_sessions WHERE id = ${id} AND user_id = ${userId}
				ON CONFLICT (session_id, email) DO UPDATE SET role = excluded.role`;
			return !known;
		});
	}

	async uninvite(userId: string, id: string, email: string): Promise<void> {
		await this.sql`
			DELETE FROM session_invites USING work_sessions
			WHERE session_id = work_sessions.id AND session_id = ${id} AND user_id = ${userId}
				AND session_invites.email = ${email}`;
	}

	/**
	 * Says what the document's link lets people do, making it when there is none, or ends it with
	 * null. A later link is another one.
	 */
	async setLink(userId: string, id: string, role: ShareRole | null): Promise<void> {
		if (role !== null)
			await this.sql`
				INSERT INTO session_links (session_id, token, role)
				SELECT id, ${newToken()}, ${role} FROM work_sessions
				WHERE id = ${id} AND user_id = ${userId}
				ON CONFLICT (session_id) DO UPDATE SET role = excluded.role`;
		else
			await this.sql`
				DELETE FROM session_links USING work_sessions
				WHERE session_id = work_sessions.id AND session_id = ${id} AND user_id = ${userId}`;
	}

	/** Counts an invitation about to be sent. False when the user has sent the day's already. */
	async countInvitation(userId: string): Promise<boolean> {
		const counted = await this.sql`
			INSERT INTO invitations_sent AS held (user_id, day, sent) VALUES (${userId}, current_date, 1)
			ON CONFLICT (user_id) DO UPDATE SET day = current_date,
				sent = CASE WHEN held.day = current_date THEN held.sent + 1 ELSE 1 END
			WHERE held.day <> current_date OR held.sent < ${INVITATIONS_PER_DAY}
			RETURNING 1`;
		return counted.length > 0;
	}

	/**
	 * What the person may do with a document of somebody else's: what their invitation or its link
	 * gives, whichever is more. Only somebody signed in can change it.
	 */
	async access(
		id: string,
		by: { email: string | undefined; link: string | null },
	): Promise<Access | null> {
		if (!UUID.test(id)) return null;
		const [row] = await this.sql`
			SELECT users.id, display_name, users.email, session_invites.role AS invited,
				session_links.role AS linked
			FROM work_sessions JOIN users ON users.id = user_id
				LEFT JOIN session_invites ON session_invites.session_id = work_sessions.id
					AND session_invites.email = ${by.email ?? null}
				LEFT JOIN session_links ON session_links.session_id = work_sessions.id
					AND token = ${by.link}
			WHERE work_sessions.id = ${id}`;
		if (row === undefined || (row.invited === null && row.linked === null)) return null;
		const name = String(row.display_name);
		const edits = by.email !== undefined && [row.invited, row.linked].includes("edit");
		return {
			ownerId: String(row.id),
			owner: row.invited === null ? { name } : { name, email: String(row.email) },
			role: edits ? "edit" : "view",
		};
	}

	/** The documents an address is invited to. */
	async withAddress(email: string): Promise<SharedDocument[]> {
		const rows = await this.sql`
			SELECT work_sessions.id, tool, title, modified_at, display_name, users.email
			FROM session_invites JOIN work_sessions ON work_sessions.id = session_id
				JOIN users ON users.id = user_id
			WHERE session_invites.email = ${email} AND users.email <> ${email}
			ORDER BY modified_at DESC LIMIT ${LISTED}`;
		return rows.map((row) => ({
			id: String(row.id),
			tool: String(row.tool),
			title: String(row.title),
			modifiedAt: (row.modified_at as Date).getTime(),
			owner: { name: String(row.display_name), email: String(row.email) },
		}));
	}

	/** Everything the user shares, for the download of their data. */
	async byUser(
		userId: string,
	): Promise<{ title: string; people: Sharing["people"]; link: ShareRole | null }[]> {
		const rows = await this.sql`
			SELECT title, session_links.role, ${this.invited()}
			FROM work_sessions LEFT JOIN session_links ON session_id = work_sessions.id
			WHERE user_id = ${userId} ORDER BY title`;
		return rows.flatMap((row) => {
			const people = toPeople(row);
			const link = row.role === null ? null : toRole(row.role);
			return link !== null || people.length > 0 ? [{ title: String(row.title), people, link }] : [];
		});
	}

	/** Takes an address off a document's list. False when it was not on it. */
	async leave(email: string, id: string): Promise<boolean> {
		if (!UUID.test(id)) return false;
		const left = await this.sql`
			DELETE FROM session_invites WHERE session_id = ${id} AND email = ${email} RETURNING 1`;
		return left.length > 0;
	}
}
