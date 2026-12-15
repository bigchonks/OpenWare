import { expect, test } from "vitest";
import {
	type Editor,
	hundredths,
	importLabelFile,
	type Labels,
	labelNames,
	labelSpans,
	makeLabels,
	makeTone,
	openFiles,
	random,
	spanName,
	word,
} from "./support.ts";

/** A row of the Label Editor, as edit.label-editor takes it. */
interface Row {
	track: number;
	text: string;
	start: number;
	end: number;
}

/** A tone and a label file drawn for `id`, imported. */
async function toneWithLabels(id: string): Promise<{ tool: Editor; labels: Labels }> {
	const values = random(id);
	const [tone, labels] = [makeTone(values), makeLabels(values)];
	const tool = await openFiles(tone.file);
	await importLabelFile(tool, labels);
	expect(labelSpans(tool, 1)).toEqual(labelNames(labels));
	return { tool, labels };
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
	const { tool, labels } = await toneWithLabels("audio.label-editor.edit");
	const values = random("audio.label-editor.edit changes");
	const text = word(values, [labels.point.text.toLowerCase(), labels.region.text.toLowerCase()]);
	const end = hundredths(values, labels.region.end + 0.02, 0.88);
	const [first, second] = rows(tool);
	if (first === undefined || second === undefined) throw new Error("the Label Editor has two rows");
	await tool.run("edit.label-editor", { labels: [first, { ...second, text, end }] });
	expect(labelSpans(tool, 1)).toEqual([
		labelNames(labels)[0],
		spanName(text, labels.region.start, end),
	]);
});

test("audio.label-editor.delete", async () => {
	const { tool, labels } = await toneWithLabels("audio.label-editor.delete");
	await tool.run("edit.label-editor", { labels: rows(tool).slice(1) });
	expect(labelSpans(tool, 1)).toEqual(labelNames(labels).slice(1));
});
