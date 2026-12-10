import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { type Args, type Command, command } from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import {
	project,
	setProject,
	setStartingTags,
	type Tags,
	tagsOfNewProject,
} from "../../model/project.ts";
import { keep, keptValue, onSessionStart } from "../../model/session-parts.ts";
import { joinBytes } from "../../shared/join-bytes.ts";
import { commentList } from "./logic/comment-list.ts";
import { id3Tag } from "./logic/id3-tag.ts";
import { tagAiff } from "./logic/tag-aiff.ts";
import { tagFlac } from "./logic/tag-flac.ts";
import { tagOgg } from "./logic/tag-ogg.ts";
import { tagWav } from "./logic/tag-wav.ts";

/** The tags the Edit Metadata Tags dialog lists first, each its arg, its name and its row's label. */
export const STANDARD_TAGS = [
	["artistName", "ARTIST", "Artist Name"],
	["trackTitle", "TITLE", "Track Title"],
	["albumTitle", "ALBUM", "Album Title"],
	["trackNumber", "TRACKNUMBER", "Track Number"],
	["year", "YEAR", "Year"],
	["genre", "GENRE", "Genre"],
	["comments", "COMMENTS", "Comments"],
] as const;
const STANDARD_NAMES = new Set<string>(STANDARD_TAGS.map(([, name]) => name));
/** The most characters a tag's value may have, and the most tags Add may make. */
const LONGEST = 10_000;
const MOST_ADDED = 100;
/** Where the tags new projects start with are kept between sessions. */
const DEFAULT_KEY = "metadataDefault";

const [metadataOpen, setMetadataOpen] = createSignal(false);

/** The value the project has for the tag `name`; empty without one. */
const tagValue = (name: string) => project.tags.find(([each]) => each === name)?.[1] ?? "";
/** The project's tags that Add made, which are not among the standard ones. */
const addedTags = (): Tags => project.tags.filter(([name]) => !STANDARD_NAMES.has(name));

/** `value` as a tag's text, `kept` when left out; refuses anything but text or a number, and text too long. */
function textOf(value: unknown, kept: string, label: string): string {
	if (value === undefined) return kept;
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	if (typeof value !== "string") throw new Error(`${label} takes text.`);
	if (value.length > LONGEST) throw new Error(`${label} takes at most ${LONGEST} characters.`);
	return value;
}

/** The name of an added tag without the spaces around it; refuses an empty one, one with = or control characters, and a standard one. */
function addedName(name: string): string {
	const trimmed = name.trim();
	if (!/^[^=\p{Cc}]+$/u.test(trimmed))
		throw new Error(`A tag's name needs text without = or control characters, not "${trimmed}".`);
	if (STANDARD_NAMES.has(trimmed.toUpperCase()))
		throw new Error(`${trimmed} has its own row; set it there.`);
	return trimmed;
}

/** The added tags `value` gives as {tag: value}, in its order; refuses anything else. */
function addedTagsOf(value: unknown): Tags {
	if (typeof value !== "object" || value === null || Array.isArray(value))
		throw new Error("custom takes the added tags by name, as {tag: value}.");
	const entries = Object.entries(value);
	if (entries.length > MOST_ADDED) throw new Error(`At most ${MOST_ADDED} tags can be added.`);
	const named = entries.map(([name, text]) => [addedName(name), textOf(text, "", name)] as const);
	return [...new Map(named)];
}

/** Sets the tags `args` give, keeping those left out; a change is one step of the undo history. */
function editMetadata(args: Args): void {
	const standard = STANDARD_TAGS.map(
		([arg, name, label]) => [name, textOf(args[arg], tagValue(name), label)] as const,
	);
	const added = args.custom === undefined ? addedTags() : addedTagsOf(args.custom);
	const tags = [...standard, ...added].filter(([, value]) => value !== "");
	if (JSON.stringify(tags) === JSON.stringify(project.tags)) return;
	setProject("tags", tags);
	pushState("Edit Metadata Tags", "Metadata Tags");
}

export const editCommand = command("edit.metadata", "Metadata Tags", undefined, editMetadata);
export const commands: Command[] = [editCommand];

/** Edit > Metadata Editor, which opens the Edit Metadata Tags dialog. */
export const metadataItem: Command = {
	name: "Metadata Editor",
	run: () => setMetadataOpen(true),
};

/** Makes `tags` the tags new projects start with, now and in later sessions, as Set Default does. */
export function setDefaultTags(tags: Tags): void {
	setStartingTags(tags);
	keep(DEFAULT_KEY, tags);
}

const isTag = (tag: unknown) =>
	Array.isArray(tag) && typeof tag[0] === "string" && typeof tag[1] === "string";
// Each session starts with the tags last set as the default, none on first use.
onSessionStart(() => {
	const kept = keptValue(DEFAULT_KEY);
	setStartingTags(Array.isArray(kept) ? kept.filter(isTag) : []);
	setProject("tags", tagsOfNewProject());
});

/** How each format with tags writes them into an exported file. */
const TAGGERS: Record<string, (bytes: Uint8Array, tags: Tags) => Uint8Array> = {
	wav: tagWav,
	aiff: (bytes, tags) => tagAiff(bytes, id3Tag(tags)),
	flac: (bytes, tags) => tagFlac(bytes, commentList(tags)),
	mp3: (bytes, tags) => joinBytes([id3Tag(tags), bytes]),
	ogg: (bytes, tags) => tagOgg(bytes, commentList(tags)),
	opus: (bytes, tags) => tagOgg(bytes, commentList(tags)),
};

/** The exported file with the project's tags written in as its format holds them, judged by its extension; as it was without tags or in a format without them. */
export function withTags(file: HeadlessFile): HeadlessFile {
	const extension = file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase();
	const tag = TAGGERS[extension];
	if (tag === undefined || project.tags.length === 0) return file;
	return { ...file, bytes: tag(file.bytes, project.tags) };
}

export { metadataOpen, setMetadataOpen };
