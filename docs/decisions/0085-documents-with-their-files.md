# D85: Documents are saved with their files, and only what changed is sent

Status: accepted.

## Context

A document in an app was saved to the account without the pictures, sound and video in it: those were in the browser that added them. Opened on another computer, a presentation lacked its pictures. And each save sent the document's whole text again.

## Options considered

- **Put the files into the saved state.** Every save would send every picture again.
- **Store each file once and have the state name it.** Apps already keep a document's files apart, in scratch storage, and name them in their state.
- **Have apps send each edit as it is made.** It is what working together at once needs. Every app would have to be written for it.

## Decision

- **The shell sends each file once.** It finds the files by the paths in the state, so no app changes. The account keeps each once by its SHA-256, for all of the account's documents.
- **Of the state only the changes are sent**, for the state the account has. Whenever that is another one, the shell sends the whole.
- **What does not fit stays on the device** and the page says which file and why. The rest of the document is saved.
- **An app may keep 1 GB on a device**, in place of 50 MB.

## Consequences

- A saved document opens complete anywhere, and its first save takes as long as its files are large.
- Free accounts fill up sooner: files in documents count towards the 1 GB.
- The audio editor keeps its work in projects, not in a session's state, so nothing changes for it.
- Two people, or two tabs, in one document still overwrite each other. Working together needs its own design.
