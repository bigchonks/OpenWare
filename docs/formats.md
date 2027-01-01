# Submission formats

A miner seals each project's submission into a bundle, encrypts it into a blob, uploads the blob to the coordinator, and commits the keys to the chain under a timelock. This page defines each format byte by byte. Test vectors are in [`subnet/shared/tests/vectors/sealing.json`](../subnet/shared/tests/vectors/sealing.json), and the code is in [`sealing.py`](../subnet/shared/src/openware_shared/sealing.py).

## Bundle

UTF-8 JSON with sorted keys and no whitespace (`separators=(",", ":")`), non-ASCII characters kept as is:

```json
{"format":1,"manifest":{...},"patch":"diff --git ...","project":"press"}
```

| Key | Holds |
|---|---|
| `format` | `1` |
| `project` | The project id. Must equal `manifest.project`. |
| `manifest` | The manifest: the project, the main commit the change was written on and the score it claims ([`manifest.schema.json`](../schemas/manifest.schema.json)) |
| `patch` | The patch, as `git diff --full-index --no-renames` prints it. Copy, rename and binary headers are refused |

`bundle_sha256` is the SHA-256 of these bytes. No string in the bundle may hold a NUL character or half a surrogate pair, also not as a JSON escape such as `\u0000` or `\ud800`: such a bundle is recorded as `invalid` with `MINER_SEAL`.

## Blob

```
blob = "OPENWAREB1\0" || nonce (12 bytes) || AES-256-GCM(key, nonce, bundle, associated data = "OPENWAREB1\0")
```

The key `K` is 32 random bytes, new for every submission. The GCM tag (16 bytes) ends the ciphertext. `blob_sha256` is the SHA-256 of the whole blob.

## Upload

`POST /v1/uploads?project=<id>&bundle_sha256=<hex>&round=<n>`, with the blob as the body, signed with the miner's hotkey (btauth/1, addressed to the coordinator's hotkey). The signature covers the path, the query and the body hash, so the coordinator knows which hotkey promised which bundle digest. The coordinator stores the blob under `blob_sha256`. It answers 409 when the hotkey already submits to as many projects this round as `uploads.projects_per_miner` allows, or the project already has its `uploads.miners_per_project` miners ([`product/rounds.yaml`](../product/rounds.yaml)). A miner that uploads again for the same project keeps its place. Its three newest uploads stay until the round closes, and only the one its commitment names after that.

## Commitment

One `Commitments.set_commitment` call per round holds every project the miner submits to. Its plaintext is split into fields of at most 780 bytes, because a timelocked field holds 1,024 bytes of ciphertext and timelock encryption adds 244. Each field is:

```
version (1 byte, = 1) || round (8 bytes, big-endian) || count (1 byte) || entries
entry = project length (1 byte) || project id (UTF-8) || blob_sha256 (32) || bundle_sha256 (32) || K (32)
```

Each field is sealed with timelock encryption to the drand round at which the coordinator round closes, and is sent as a `TimelockEncrypted` field. An entry for a project with an id of 11 letters takes 108 bytes, so one field holds 7 such entries. A commitment may use up to 3 fields. Every field must name the same round, and each project appears once.

The chain decrypts each field on its own at the drand round and appends it to `RevealedCommitments`, with the reveal block. Validators and the coordinator read the fields of one reveal block together.

## Checks after reveal

A submission is valid only if all of these hold. Otherwise it is recorded in the ledger as `invalid` with `MINER_SEAL` or `MINER_NOT_ELIGIBLE`.

1. The commitment was made inside the round, its fields name that round, and they were sealed to the round's closing drand round. It is the hotkey's last commitment sealed to that drand round, and the hotkey made no other commitment between it and its reveal: a new commitment replaces the earlier one on the chain, so a reveal after it is not the earlier one's.
2. The hotkey is registered and its coldkey is not banned. The project exists and is not paused.
3. An upload from the same hotkey, in the same round, has this `blob_sha256`, and the signed `project` and `bundle_sha256` match the entry.
4. The blob opens with `K`, the bundle's SHA-256 is `bundle_sha256`, and the bundle names the same project.

Validators repeat checks 3 and 4 against the chain's reveal themselves before they evaluate anything the coordinator hands them.
