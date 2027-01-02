import { createUniqueId, For } from "solid-js";
import { documentFormat } from "../../../model/document.ts";
import { documentStatistics } from "../../../model/statistics.ts";
import { t } from "../../../text.ts";
import { sizeText } from "../logic/size-text.ts";
import "./statistics-list.css";

function dateText(date: string): string {
	return new Date(date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** What stands for something that no file tells. */
function unknownText(): string {
	return documentFormat() === null ? t("properties.not-saved") : t("properties.unknown");
}

/** The names of the counts and dates with what each reads, in the order that they are shown. */
function shownStatistics(): (readonly [string, string])[] {
	const { size, created, modified, lastModifiedBy, ...counts } = documentStatistics();
	return [
		[t("properties.size"), size === null ? unknownText() : sizeText(size)],
		[t("word-count.pages"), counts.pages.toLocaleString()],
		[t("word-count.words-label"), counts.words.toLocaleString()],
		[t("word-count.characters"), counts.characters.toLocaleString()],
		[t("word-count.characters-with-spaces"), counts.charactersWithSpaces.toLocaleString()],
		[t("word-count.paragraphs"), counts.paragraphs.toLocaleString()],
		[t("word-count.lines"), counts.lines.toLocaleString()],
		[t("properties.editing-time"), t("properties.minutes", { count: counts.editingMinutes })],
		[t("properties.created"), created === null ? unknownText() : dateText(created)],
		[t("properties.modified"), modified === null ? unknownText() : dateText(modified)],
		[t("properties.modified-by"), lastModifiedBy ?? unknownText()],
	];
}

/** What the document holds and when it was made and saved, each beside its name. */
export function StatisticsList() {
	const id = createUniqueId();
	return (
		<section class="statistics-list">
			<h3 id={id}>{t("properties.statistics")}</h3>
			<div role="status" aria-labelledby={id}>
				<dl>
					<For each={shownStatistics()}>
						{([name, text]) => (
							<div class="statistics-list__row">
								<dt>{name}</dt>
								<dd>{text}</dd>
							</div>
						)}
					</For>
				</dl>
			</div>
		</section>
	);
}
