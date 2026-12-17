import type { JsonValue } from "@openware/tool-sdk";

/** The session an app runs in: where its state comes from and goes to. */
export interface SessionLink {
	load(): Promise<JsonValue | null>;
	save(state: JsonValue, title: string | undefined): void;
	/** Whether the session is the one on screen. Only that one is offered handed-over files. */
	shown(): boolean;
}

/** A session that keeps nothing, always on screen. */
export const NO_SESSION: SessionLink = {
	load: async () => null,
	save: () => {},
	shown: () => true,
};
