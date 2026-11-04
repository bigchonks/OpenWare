import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	Detector,
	type DetectorEvents,
	getDefaultOptions,
	type IMapFrame,
	MemoryStore,
	Statistic,
} from "@jscpd/core";
import { getFormatByFile, Tokenizer } from "@jscpd/tokenizer";

/** jscpd's defaults: a clone spans at least 5 lines and 50 tokens. */
const MIN_LINES = 5;
const MIN_TOKENS = 50;

/** Lines that jscpd reports as duplicated within `files`. Paths are relative to `root`. */
export async function duplicatedLines(root: string, files: string[]): Promise<number> {
	const options = { ...getDefaultOptions(), minLines: MIN_LINES, minTokens: MIN_TOKENS };
	const detector = new Detector(new Tokenizer(), new MemoryStore<IMapFrame>(), [], options);
	const statistic = new Statistic();
	for (const [event, handler] of Object.entries(statistic.subscribe())) {
		if (handler !== undefined) detector.on(event as DetectorEvents, handler);
	}
	for (const file of files) {
		const format = getFormatByFile(file);
		if (format !== undefined) {
			await detector.detect(file, readFileSync(join(root, file), "utf8"), format);
		}
	}
	return statistic.getStatistic().total.duplicatedLines;
}
