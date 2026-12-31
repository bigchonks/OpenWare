import { isBinaryData, tagOf } from "./binary.ts";
import type { Method } from "./protocol.ts";

export const LIMITS = {
	nameLength: 255,
	messageLength: 500,
	titleLength: 120,
	labelLength: 40,
	acceptEntries: 50,
	sendFiles: 50,
	pathLength: 200,
	pathDepth: 8,
	telemetryNameLength: 60,
	telemetryProps: 20,
	telemetryValueLength: 200,
	renderOptionsBytes: 16_384,
	placeLength: 4_000,
} as const;

type Check = (value: unknown) => string | null;

const PATH_SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
const ACCEPT_ENTRY = /^(\.[A-Za-z0-9]+|[a-z]+\/[a-z0-9.+*-]+)$/;
const EVENT_NAME = /^[a-z][a-z0-9_]*$/;
const MIME_TYPE = /^[a-z]+\/[a-z0-9.+-]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(max: number, optional = false): Check {
	return (value) => {
		if (value === undefined && optional) return null;
		if (typeof value !== "string" || value.length === 0) return "must be a non-empty string";
		return value.length > max ? `must be at most ${max} characters` : null;
	};
}

/** A string of 1 to `max` characters, not counting spaces at either end. */
function trimmedText(max: number, optional = false): Check {
	return (value) => {
		if (value === undefined && optional) return null;
		const length = typeof value === "string" ? value.trim().length : 0;
		return length >= 1 && length <= max
			? null
			: `must be a string of 1 to ${max} characters, not counting spaces at either end`;
	};
}

function oneOf(values: readonly string[]): Check {
	return (value) =>
		value === undefined || values.includes(value as string)
			? null
			: `must be one of ${values.join(", ")}`;
}

const optionalBoolean: Check = (value) =>
	value === undefined || typeof value === "boolean" ? null : "must be a boolean";

const optionalCount: Check = (value) =>
	value === undefined || (Number.isSafeInteger(value) && Number(value) >= 0)
		? null
		: "must be a whole number, 0 or more";

const mimeType: Check = (value) =>
	value === undefined || (typeof value === "string" && MIME_TYPE.test(value))
		? null
		: "must be a MIME type";

const binary: Check = (value) =>
	isBinaryData(value) ? null : "must be an ArrayBuffer, Uint8Array or Blob";

const accept: Check = (value) => {
	if (value === undefined) return null;
	if (!Array.isArray(value) || value.length > LIMITS.acceptEntries) {
		return `must be an array of at most ${LIMITS.acceptEntries} entries`;
	}
	return value.every((entry) => typeof entry === "string" && ACCEPT_ENTRY.test(entry))
		? null
		: 'entries must be extensions (".pdf"), MIME types or type families ("image/*")';
};

const SEND_FILE: Record<string, Check> = {
	name: text(LIMITS.nameLength),
	data: binary,
	type: mimeType,
};

/** The first problem with one file of files.send, or null. */
function sendFileProblem(file: unknown): string | null {
	if (!isRecord(file)) return "must be an object";
	const unknownKey = Object.keys(file).find((key) => !Object.hasOwn(SEND_FILE, key));
	if (unknownKey !== undefined) return `has an unknown field "${unknownKey}"`;
	for (const [key, check] of Object.entries(SEND_FILE)) {
		const problem = check(file[key]);
		if (problem !== null) return `${key} ${problem}`;
	}
	return null;
}

const sendFiles: Check = (value) => {
	if (!Array.isArray(value) || value.length === 0 || value.length > LIMITS.sendFiles) {
		return `must be an array of 1 to ${LIMITS.sendFiles} files`;
	}
	for (const [index, file] of value.entries()) {
		const problem = sendFileProblem(file);
		if (problem !== null) return `file ${index + 1} ${problem}`;
	}
	return null;
};

const scratchPath: Check = (value) => {
	if (typeof value !== "string" || value.length === 0 || value.length > LIMITS.pathLength) {
		return `must be a string of 1 to ${LIMITS.pathLength} characters`;
	}
	const segments = value.split("/");
	if (segments.length > LIMITS.pathDepth) return `must have at most ${LIMITS.pathDepth} segments`;
	return segments.every((segment) => PATH_SEGMENT.test(segment))
		? null
		: "segments may contain letters, digits, '.', '_' and '-' and must not start with '.'";
};

const isTelemetryName = (value: unknown): boolean =>
	typeof value === "string" && EVENT_NAME.test(value) && value.length <= LIMITS.telemetryNameLength;

const telemetryName: Check = (value) =>
	isTelemetryName(value)
		? null
		: `must be lower snake case, at most ${LIMITS.telemetryNameLength} characters`;

const telemetryProps: Check = (value) => {
	if (value === undefined) return null;
	if (!isRecord(value)) return "must be an object";
	const entries = Object.entries(value);
	if (entries.length > LIMITS.telemetryProps)
		return `must have at most ${LIMITS.telemetryProps} keys`;
	const valid = entries.every(
		([key, prop]) =>
			isTelemetryName(key) &&
			((typeof prop === "number" && Number.isFinite(prop)) ||
				typeof prop === "boolean" ||
				(typeof prop === "string" && prop.length <= LIMITS.telemetryValueLength)),
	);
	return valid
		? null
		: `keys must be lower snake case, at most ${LIMITS.telemetryNameLength} characters; values strings of at most ${LIMITS.telemetryValueLength} characters, finite numbers or booleans`;
};

/** Whether a value is what JSON holds, so that its serialised size is its real size. */
function isJson(value: unknown): boolean {
	if (value === null || typeof value === "string" || typeof value === "boolean") return true;
	if (typeof value === "number") return Number.isFinite(value);
	if (Array.isArray(value)) return value.every(isJson);
	return tagOf(value) === "[object Object]" && Object.values(value as object).every(isJson);
}

const NOT_JSON =
	"must hold only JSON values: strings, finite numbers, booleans, null, arrays and objects";

const renderOptions: Check = (value) => {
	if (value === undefined) return null;
	if (!isRecord(value)) return "must be an object";
	try {
		// Serialising first bounds the size and refuses cycles before the walk below.
		if (JSON.stringify(value).length > LIMITS.renderOptionsBytes)
			return `must serialise to at most ${LIMITS.renderOptionsBytes} bytes`;
		return isJson(value) ? null : NOT_JSON;
	} catch {
		return NOT_JSON;
	}
};

const jsonValue: Check = (value) => {
	try {
		// Serialising first refuses cycles before the walk below.
		JSON.stringify(value);
		return isJson(value) ? null : NOT_JSON;
	} catch {
		return NOT_JSON;
	}
};

const place: Check = (value) =>
	jsonValue(value) ??
	(JSON.stringify(value).length > LIMITS.placeLength
		? `must be at most ${LIMITS.placeLength} characters as JSON`
		: null);

const SCHEMAS: Record<Method, Record<string, Check> | null> = {
	"files.open": { accept, multiple: optionalBoolean },
	"files.save": { name: text(LIMITS.nameLength), data: binary, type: mimeType },
	"files.send": { files: sendFiles },
	"files.print": { name: text(LIMITS.nameLength), data: binary },
	"storage.scratch.read": { path: scratchPath },
	"storage.scratch.write": { path: scratchPath, data: binary },
	"storage.scratch.delete": { path: scratchPath },
	"storage.scratch.list": null,
	"storage.scratch.usage": null,
	"ui.toast": {
		message: text(LIMITS.messageLength),
		kind: oneOf(["info", "success", "error"]),
	},
	"ui.dialog": {
		title: text(LIMITS.titleLength),
		message: text(LIMITS.messageLength),
		confirmLabel: text(LIMITS.labelLength, true),
		cancelLabel: text(LIMITS.labelLength, true),
		tone: oneOf(["default", "danger"]),
	},
	"telemetry.event": { name: telemetryName, props: telemetryProps },
	"user.current": null,
	"entitlements.check": { feature: text(80) },
	"cloud.list": { accept },
	"cloud.open": { id: text(80, true) },
	"cloud.save": {
		name: text(LIMITS.nameLength),
		data: binary,
		type: mimeType,
		id: text(80, true),
	},
	"render.submit": { kind: text(80), input: binary, options: renderOptions },
	"audio.record.microphones": null,
	"audio.record.start": { microphone: text(LIMITS.nameLength, true) },
	"audio.record.stop": null,
	"session.state.load": null,
	"session.state.save": {
		state: jsonValue,
		title: trimmedText(LIMITS.titleLength, true),
		version: optionalCount,
	},
	"session.place.show": { place },
};

/** Returns a description of the first problem with `params`, or null when they are valid. */
export function validateParams(method: Method, params: unknown): string | null {
	const schema = SCHEMAS[method];
	if (schema === null)
		return params === null || params === undefined ? null : "takes no parameters";
	if (!isRecord(params)) return "params must be an object";
	const unknownKey = Object.keys(params).find((key) => !Object.hasOwn(schema, key));
	if (unknownKey !== undefined) return `unknown parameter "${unknownKey}"`;
	for (const [key, check] of Object.entries(schema)) {
		const problem = check(params[key]);
		if (problem !== null) return `${key} ${problem}`;
	}
	return null;
}
