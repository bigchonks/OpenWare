# D25: Commitment format

Status: accepted

## Context

One commitment per round must carry every project a miner submits to. A timelocked field holds 1,024 bytes of ciphertext, and timelock encryption adds 244. The chain reveals each field separately.

## Decision

A compact binary plaintext: version, round number, then per project its id, blob digest, bundle digest and AES key. Entries split across up to 3 fields, each naming the round. Blobs are AES-256-GCM over a canonical JSON bundle. The formats and test vectors are in `docs/formats.md`.

## Consequences

One field holds about 7 projects, and a commitment up to about 20. Every field can be checked on its own, and a validator can confirm any task against the chain without trusting the coordinator.
