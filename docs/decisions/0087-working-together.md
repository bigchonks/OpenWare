# D87: People work on one document together through a live room

Status: accepted.

## Context

[D86](0086-sharing-documents.md) lets people view a shared document. Two people who save one still overwrite each other. The owner wants people to work on a document at the same time and see each other's changes about a second later, in Slides and Press first.

## Options considered

- **One at a time.** A lock is simple, and not what people expect.
- **Every keystroke merged, as in the best known online office apps.** Each app's document would have to be rebuilt around a shared data type. Slides and Press keep Office files, whose parts are XML.
- **Send commands.** Each app would run everybody's commands in one order. A command acts on what is selected, so every app would have to keep everyone's selection.
- **Merge states.** Apps already give the shell their document as a state, and the shell already sends only what changed.

Where to merge: in the room, in the shell or in the app. Only the app knows what was typed since the last save, so merging anywhere else would need a second merge there.

## Decision

- **A shared document has a live room**, a Durable Object in the accounts Worker. It holds the latest version, takes one change at a time, each made to that version, and passes it on. It saves to the owner's account every few seconds and when the last person leaves.
- **The SDK merges, inside the app's page.** A change that comes too late is not taken. The app hears of what it missed, the SDK merges it with what the person has, and that is sent again.
- **The merge is by structure**: by key, by list item, by XML element and by word (`packages/tool-sdk/src/merge`). What either person adds stays, what either takes out is gone, and where both changed the same words the later change is kept.
- **An app takes part with one call**, `session.follow`, and the capability `session.live`. It has to keep the person's place, undo only their own work, and name new things at random.
- **Everyone sees what the others have selected and where they type.** The room gives each person a colour nobody else in it has, and passes places on without keeping them. A place is a value of the app's own, as only the app knows what can be selected in it. It is sent after the change it belongs to, so that it always fits the document it arrives in.
- **People who can edit need an account.** The owner says who can view and who can edit, for each person and for the link.
- **The page keeps what the room may lose.** A room that ends before it saved gets the document back from a page that has it, so nothing readable is stored on the way.

## Consequences

- An app without `session.live` can still be shared to view.
- Two people who type the same sentence at the same second may get their words in an unexpected order. Nothing is lost and the file stays valid.
- A document of more than 20 MB without its files cannot be worked on together.
- A large picture or video holds back its own person's changes until it is uploaded, and nobody else's.
- Rooms use the Durable Objects that the Workers Paid plan includes. They sleep while nobody changes anything.
- Seeing other people's cursors is not part of this.
