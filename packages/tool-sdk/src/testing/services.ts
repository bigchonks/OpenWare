import { accepts } from "../accept.ts";
import { byteLength, toArrayBuffer } from "../binary.ts";
import type { Handlers } from "../dispatch.ts";
import { OpenwareError } from "../errors.ts";
import type { CloudFile, OpenedCloudFile, RenderJob, User } from "../types.ts";

export type ServiceMethods =
	| "user.current"
	| "entitlements.check"
	| "cloud.list"
	| "cloud.open"
	| "cloud.save"
	| "render.submit";

export interface ServiceState {
	user: User | null;
	entitlements: Set<string>;
	cloud: Map<string, OpenedCloudFile>;
	renderJobs: RenderJob[];
	/** Chooses a file when cloud.open is called without an id. Returns null to cancel. */
	pickCloudFile: (files: CloudFile[]) => string | null;
}

export const TEST_USER: User = { id: "user-test", displayName: "Test User", plan: "free" };

export function createServiceState(overrides: Partial<ServiceState> = {}): ServiceState {
	return {
		user: TEST_USER,
		entitlements: new Set(),
		cloud: new Map(),
		renderJobs: [],
		pickCloudFile: (files) => files[0]?.id ?? null,
		...overrides,
	};
}

/** The accounts service's limits: one file, and all of an account's files together. */
const MAX_FILE_BYTES = 100 * 1024 * 1024;
const STORAGE_LIMIT = 1024 ** 3;

function metadata(file: OpenedCloudFile): CloudFile {
	const { data: _data, ...rest } = file;
	return rest;
}

/** The files as the shell lists them: most recently changed first, the later save first in a tie. */
function listed(state: ServiceState): CloudFile[] {
	return [...state.cloud.values()]
		.map(metadata)
		.reverse()
		.sort((a, b) => b.modifiedAt - a.modifiedAt);
}

function requireUser(state: ServiceState): void {
	if (state.user === null) throw new OpenwareError("UNAVAILABLE", "Sign in to use cloud storage");
}

/**
 * In-memory accounts, cloud storage, entitlements and render queue. Like the shell, cloud calls
 * fail with UNAVAILABLE while `state.user` is null and saves keep to the storage limits.
 */
export function createServiceHandlers(state: ServiceState): Pick<Handlers, ServiceMethods> {
	let nextId = state.cloud.size + 1;
	return {
		"user.current": () => state.user,
		"entitlements.check": ({ feature }) => ({ allowed: state.entitlements.has(feature) }),
		"cloud.list": ({ accept }) => {
			requireUser(state);
			return listed(state).filter((file) => accepts(file, accept));
		},
		"cloud.open": ({ id }) => {
			requireUser(state);
			const chosen = id ?? state.pickCloudFile(listed(state));
			if (chosen === null) return null;
			const file = state.cloud.get(chosen);
			if (file === undefined) throw new OpenwareError("NOT_FOUND", `No cloud file "${chosen}"`);
			return file;
		},
		"cloud.save": async ({ name, data, type, id }) => {
			requireUser(state);
			const size = byteLength(data);
			if (size > MAX_FILE_BYTES)
				throw new OpenwareError("QUOTA_EXCEEDED", "Files can be at most 100 MB");
			const previous = id === undefined ? undefined : state.cloud.get(id);
			if (id !== undefined && previous === undefined)
				throw new OpenwareError("NOT_FOUND", `No cloud file "${id}"`);
			const used = [...state.cloud.values()].reduce((sum, file) => sum + file.size, 0);
			if (used - (previous?.size ?? 0) + size > STORAGE_LIMIT)
				throw new OpenwareError("QUOTA_EXCEEDED", "Your 1 GB of cloud storage is full");
			const fileId = id ?? `cloud-${nextId++}`;
			const bytes = await toArrayBuffer(data);
			// A replaced file moves to the end, so the map stays in the order of the saves.
			state.cloud.delete(fileId);
			state.cloud.set(fileId, {
				id: fileId,
				name,
				type: type ?? "application/octet-stream",
				size,
				modifiedAt: Date.now(),
				data: bytes,
			});
			return { id: fileId };
		},
		"render.submit": (job) => {
			state.renderJobs.push(job);
			return { jobId: `render-${state.renderJobs.length}` };
		},
	};
}
