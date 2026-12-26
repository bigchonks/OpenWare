import { damagedFileTests } from "../harness/damaged.ts";

// Every kind of file Press opens, and the commands that read one of their own way.
damagedFileTests([
	{
		command: "open",
		files: [
			"report.docx",
			"review.docx",
			"chart.docx",
			"shapes.docx",
			"extra.docx",
			"locked.docx",
			"template.dotx",
			"letter.odt",
			"letter.rtf",
			"notes.md",
			"page.html",
		],
	},
	{ command: "insert.pictures", files: ["photo.png", "photo.jpg", "logo.svg"] },
	{ command: "insert.text-from-file", files: ["picture.docx"] },
	{ command: "style.import", args: { styles: "all", overwrite: "yes" }, files: ["fox.docx"] },
	{ command: "review.compare", files: ["changed.docx"] },
	{ command: "design.browse-themes", files: ["teal.thmx"] },
	{ command: "mail.select-recipients", files: ["people.csv"] },
]);
