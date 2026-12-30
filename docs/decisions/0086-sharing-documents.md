# D86: Documents are shared by invitation or link, to view

Status: accepted.

## Context

A document in the account could be opened by its owner alone. People want to show their work to others and, later, work on it together. Two people who save one document still overwrite each other, so working together needs more than access.

## Options considered

- **Export a file and send that.** It needs nothing new, but every copy goes out of date.
- **Publish a document at a public address.** Simple, but it cannot be for a few people only.
- **Invite people by address, and offer a link.** What people know from other office software. It needs a record of who can open what.

For the link's token: a hash in the database would keep a leaked database from opening documents, but the owner could never copy the same link again.

## Decision

- **A document is private until it is shared.** The owner invites addresses, makes a link, or both, and can undo each at any time.
- **People can view.** Editing comes with the live room that merges what several people change. The tables have a role for it already.
- **A link needs no account. An invitation does**: it is for the verified address it names, which may have no account yet.
- **The link's token is stored as it is.** Turned off and on again, a document gets another one.
- **No app changes.** The shell opens the document in its app and saves nothing the viewer changes. A viewer can save a copy to their own account and storage.
- **The document stays the owner's**, in their storage, and goes when they delete it.
- **Invitations are limited** to 50 a day for an account and 100 people for a document, so they are no use for spam.

## Consequences

- A viewer sees the document as it was last saved when they opened it. Later changes show when they open it again.
- Viewers see the app's editing tools, and the bar says **View only**.
- We keep addresses of people who may have no account, until they are removed or the document is deleted. The privacy page says so.
- An invited person who changes their account's address has to be invited again.
- Opening another person's document gives their data to the viewer's app. The app runs in its sandbox as always, and the shell checks each file against the document's record of it.
