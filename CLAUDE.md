# meeting-actions-cli

## Purpose

A zero-dependency Node.js CLI that extracts action items (owner, task, due date) from a raw meeting transcript or notes dump. Built to kill the manual habit of pasting meeting notes into an AI chat every time you need a task list out of them.

## Architecture

- `bin/cli.js` — entire implementation. Single file, no external dependencies.
  - Heuristic extraction (default): regex-based sentence splitting, action-verb detection, owner/due-date extraction. Works fully offline.
  - `--ai` flag: optional polish pass via the Anthropic Messages API (`https://api.anthropic.com/v1/messages`, model `claude-sonnet-5`), using Node 18+'s built-in `fetch`. Requires `ANTHROPIC_API_KEY` env var; falls back gracefully to heuristic output if the key is absent or the call fails. Never required for basic usage.
  - `--json` flag: JSON output instead of the default Markdown table.
- `examples/sample-transcript.txt` — realistic test fixture used for manual verification (`npm test` runs the CLI against it).

## Conventions

- No runtime dependencies. Keep it that way — this tool's whole pitch is "just run it, no npm install."
- Node.js >=18 required (for global `fetch`).
- MIT licensed, meant to be genuinely reusable by strangers — nothing in the code should be Uzair-specific.

## How to run / test

```bash
node bin/cli.js examples/sample-transcript.txt        # Markdown output
node bin/cli.js examples/sample-transcript.txt --json  # JSON output
cat examples/sample-transcript.txt | node bin/cli.js   # stdin
node --check bin/cli.js                                 # syntax check
```

## Local memory backup

`.claude/memory/` mirrors any global Claude memory entries specific to this repo. Global memory at `~/.claude/projects/.../memory/` remains the source of truth across sessions; this folder is a durable, git-tracked backup that travels with the repo.
