# PixlBox Community decisions

## 2026-12-31 | Independent local preview

**What** — Use a clean private repository, React and a Node 24 local server. Store originals, scans, thumbnails and notes in one SQLite database. Reuse PixlBox processing, typography, purple wordmark and the Interior-derived async hook documented in AGENTS.md.

**Why** — A single database allows atomic saves and a simple offline backup. The approved visual identity and existing processing tests carry over. A new history keeps hosted operations separate.

**Alternatives considered** — Copying the full hosted app would retain its account and storage dependencies. A network file tree with a separate metadata database could suit larger libraries but requires more recovery logic.

## 2026-12-31 | Optional AI

**What** — Require an explicit server setting and a user action for each handwriting request. Send only the back preview. Leave notes editable.

**Why** — The archive works without a provider or subscription. Users decide when to disclose an image or incur API charges.

**Alternatives considered** — Automatic processing on save or passing personal keys through a hosted account. A local model remains a future option.

## 2026-12-31 | Folder transfers and local matching

**What** — Keep the live SQLite file local. Copy from read-only user selections, export Immich XMP snapshots and make verified backups to a chosen folder. Keep deleted prints recoverable. Run matching in the browser and save only confirmed examples. Require separate actions for Ollama and OpenAI.

**Why** — A mapped drive can serve as a source and destination without database locks across a network. Explicit review gives families control of names and handwriting. Partial transfers retain completed work.

**Alternatives considered** — Live network SQLite, direct Immich uploads, automatic provider fallback and assigning names without review. Each requires new trust or synchronization decisions.

## 2026-12-31 | Release and funding

**What** — Keep the project private pending an owner discussion of licensing. Leave funding links off until an account is ready.

**Why** — The owner wants to weigh licensing options before release and has deferred funding links.

**Alternatives considered** — Public release under MIT or AGPLv3. Neither license has been selected.
