import { expect, test } from "vitest";
import { type Editor, importLabels, labelSpans, openEditor } from "./support.ts";

/** A row of the Label Editor, as edit.label-editor takes it. */
interface Row {
	track: number;
	text: string;
	start: number;
	end: number;
}

/** tone.wav and labels.txt imported. */
async function toneWithLabels(): Promise<Editor> {
	const tool = await openEditor("tone.wav");
	await importLabels(tool);
	expect(labelSpans(tool, 1)).toEqual(["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	return tool;
}

/** The Label Editor's rows as it opens: every label, with the index of its track. */
function rows(tool: Editor): Row[] {
	return tool
		.state()
		.tracks.flatMap((track, index) =>
			track.kind === "label"
				? track.labels.map(({ text, start, end }) => ({ track: index, text, start, end }))
				: [],
		);
}

test("audio.label-editor.edit", async () => {
	const tool = await toneWithLabels();
	const [first, second] = rows(tool);
	if (first === undefined || second === undefined) throw new Error("the Label Editor has two rows");
	await tool.run("edit.label-editor", {
		labels: [first, { ...second, text: "Chorus", end: 0.9 }],
	});
	expect(labelSpans(tool, 1)).toEqual(["Intro, 0.200 s", "Chorus, 0.500 to 0.900 s"]);
});

test("audio.label-editor.delete", async () => {
	const tool = await toneWithLabels();
	await tool.run("edit.label-editor", { labels: rows(tool).slice(1) });
	expect(labelSpans(tool, 1)).toEqual(["Verse, 0.500 to 0.800 s"]);
});
