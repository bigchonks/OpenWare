# D96: The assistant gets the document and the everyday commands with each request

Status: accepted. Builds on [D72](0072-an-assistant-that-works-in-the-apps.md).

## Context

People saw errors such as "There is no paragraph 0." when they asked for simple things, and waited long. The causes were ours:

- The model was shown paths that count from 0, while commands count paragraphs from 1, and what it read had no numbers.
- It read a document as the app's state: 16,500 characters for a page with 249 characters of text. A longer one came in pieces.
- It got the ids of 761 commands and had to ask what each does.
- A command that was switched off answered "Done.", and one with an argument it does not have ran without it.
- Each try that failed showed in the app as the person's own problem.

A simple change took four or five answers of the model, and each takes seconds.

## Options considered

- **A stronger model.** It makes fewer mistakes, costs more, and still waits for the same answers.
- **Separate tools for common work,** such as "format a paragraph". Quick to use, but each app would need its own, and the model would know only those.
- **The same tools with everything needed at hand:** the document in words, the everyday commands in full, and what each run changed.

## Decision

- A request goes to the model with the document on screen in words and, the first time in a conversation, with what its app can do. Opening an app gives the same.
- An app words its document itself, in the numbers and names its commands take. It is optional, and the state stays for what the words leave out.
- `product/agents/common.yaml` names the everyday commands and gives tips for each app. All other commands are found by search, which gives the best ones in full.
- A run answers with what changed, so the model need not look again.
- Arguments are taken as they are meant. What would do nothing or something else is refused with the reason, and the person does not see the assistant's failed tries.
- Press gets `edit.paste-markdown`, which its spec already had, so a whole formatted text goes in with one command.
- 36 everyday requests measure how often a model gets it right, in how many answers and how fast.

## Consequences

- Most work takes two answers: the run, and the words to the person. On the 36 requests, with `deepseek-v4.1-flash-1214`, the average went from 8.4 answers to 2.4 and the median time from 14.2 to 5.4 seconds, with 36 of 36 done instead of 35.
- A first request is about 10,000 tokens longer. They are the same each time, so providers that cache the start of a request charge little for them.
- A new app needs its entry in `common.yaml`, and does well to word its document.
- Desktop apps answer without `read`, and the assistant knows them by their state as before.
