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
	/** Addresses of the people invited, in the order they were. */
	people: string[];
	/** The token in the document's link, or null while it has none. */
	link: string | null;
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
			SELECT token, ARRAY(SELECT email FROM session_invites
				WHERE session_id = work_sessions.id ORDER BY created_at, email) AS people
			FROM work_sessions LEFT JOIN session_links ON session_id = work_sessions.id
			WHERE work_sessions.id = ${id} AND user_id = ${userId}`;
		if (row === undefined) return null;
		return {
			people: (row.people as string[]).map(String),
			link: row.token === null ? null : String(row.token),
		};
	}

	/** Lets an address open the user's document. Answers whether it could not before. */
	invite(userId: string, id: string, email: string): Promise<boolean> {
		return this.locked(userId, async (tx) => {
			const people = await tx`
				SELECT email FROM session_invites JOIN work_sessions ON work_sessions.id = session_id
				WHERE session_id = ${id} AND user_id = ${userId}`;
			if (people.some((person) => person.email === email)) return false;
			if (people.length >= PEOPLE_LIMIT) throw new PeopleLimitError();
			const added = await tx`
				INSERT INTO session_invites (session_id, email)
				SELECT id, ${email} FROM work_sessions WHERE id = ${id} AND user_id = ${userId}
				RETURNING 1`;
			return added.length > 0;
		});
	}

	async uninvite(userId: string, id: string, email: string): Promise<void> {
		await this.sql`
			DELETE FROM session_invites USING work_sessions
			WHERE session_id = work_sessions.id AND session_id = ${id} AND user_id = ${userId}
				AND session_invites.email = ${email}`;
	}

	/** Makes the document's link, unless it has one, or ends it. A later link is another one. */
	async setLink(userId: string, id: string, on: boolean): Promise<void> {
		if (on)
			await this.sql`
				INSERT INTO session_links (session_id, token)
				SELECT id, ${newToken()} FROM work_sessions WHERE id = ${id} AND user_id = ${userId}
				ON CONFLICT (session_id) DO NOTHING`;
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

	/** Whose document it is, when its link or an invitation to `email` opens it. */
	async access(
		id: string,
		by: { email: string | undefined; link: string | null },
	): Promise<{ ownerId: string; owner: Owner } | null> {
		if (!UUID.test(id)) return null;
		const [row] = await this.sql`
			SELECT users.id, display_name, users.email, EXISTS (SELECT 1 FROM session_invites
				WHERE session_id = work_sessions.id AND session_invites.email = ${by.email ?? null}) AS invited
			FROM work_sessions JOIN users ON users.id = user_id
				LEFT JOIN session_links ON session_id = work_sessions.id
			WHERE work_sessions.id = ${id} AND (token = ${by.link}
				OR EXISTS (SELECT 1 FROM session_invites
					WHERE session_id = work_sessions.id AND session_invites.email = ${by.email ?? null}))`;
		if (row === undefined) return null;
		const name = String(row.display_name);
		return {
			ownerId: String(row.id),
			owner: row.invited === true ? { name, email: String(row.email) } : { name },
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
	async byUser(userId: string): Promise<{ title: string; people: string[]; link: boolean }[]> {
		const rows = await this.sql`
			SELECT title, session_links.token IS NOT NULL AS link, ARRAY(SELECT email FROM session_invites
				WHERE session_id = work_sessions.id ORDER BY created_at, email) AS people
			FROM work_sessions LEFT JOIN session_links ON session_id = work_sessions.id
			WHERE user_id = ${userId} ORDER BY title`;
		return rows.flatMap((row) => {
			const people = (row.people as string[]).map(String);
			const link = row.link === true;
			return link || people.length > 0 ? [{ title: String(row.title), people, link }] : [];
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
