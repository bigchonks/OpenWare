/** The media types of the files Export Audio saves, by extension. */
const TYPES: Record<string, string> = {
	wav: "audio/wav",
	w64: "audio/x-w64",
	aiff: "audio/aiff",
	au: "audio/basic",
	flac: "audio/flac",
	mp3: "audio/mpeg",
	ogg: "audio/ogg",
	opus: "audio/ogg",
	zip: "application/zip",
};

/** The media type of a saved file, by its extension. */
export function fileType(name: string): string {
	const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
	return TYPES[extension] ?? "application/octet-stream";
}
