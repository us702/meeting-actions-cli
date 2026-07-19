# meeting-actions-cli

Turn a raw meeting transcript or notes dump into a clean action items list — no more pasting your notes into ChatGPT every Friday to ask "what did we actually agree to do here?"

## Why

Every team has the same ritual after a meeting: someone pastes the raw notes or transcript into an AI chat and asks it to pull out the action items. It works, but it's a manual copy-paste step every single time, and it requires an API key/account just to do basic text extraction that a small script can do locally.

`meeting-actions-cli` does the extraction locally with zero dependencies and zero required API keys. It looks for action-oriented language ("X will...", "X needs to...", "action item: ..."), pulls out the likely owner and due date, and prints a clean Markdown table (or JSON, for piping into other tools). If you want sharper extraction — better handling of pronouns, merged duplicates, cleaner phrasing — pass `--ai` and it'll use your `ANTHROPIC_API_KEY` to polish the results, but that's entirely optional.

## Quick start

```bash
node bin/cli.js examples/sample-transcript.txt
```

No install, no dependencies, no build step. Requires Node.js 18+ (for built-in `fetch`, only used by `--ai`).

## Usage

```bash
# From a file
meeting-actions notes.txt

# From stdin
cat notes.txt | meeting-actions

# JSON output (for piping into your task tracker, etc.)
meeting-actions notes.txt --json

# Optional AI polish (requires ANTHROPIC_API_KEY env var)
meeting-actions notes.txt --ai
```

To use it as a global command:

```bash
npm link
meeting-actions notes.txt
```

## Example

Input (`examples/sample-transcript.txt`):

```
James will fix the flaky checkout test by Friday.
Priya should rewrite the pricing page copy by next Tuesday.
Action item: Tom to follow up on the vendor contract renewal by end of week.
```

Output:

```
# Action Items (sample-transcript.txt)

| Owner | Task | Due |
| --- | --- | --- |
| James | will fix the flaky checkout test by Friday | Friday |
| Priya | should rewrite the pricing page copy by next Tuesday | next Tuesday |
| Tom | to follow up on the vendor contract renewal by end of week | end of week |
```

## How it works

The heuristic pass splits the transcript into sentences, flags ones containing action-oriented language (will / needs to / should / action item / etc.), then extracts:

- **Owner** — a capitalized name at the start of the sentence
- **Due date** — phrases like "by Friday", "due next week", "EOD", or an ISO date
- **Task** — the cleaned-up remainder of the sentence

This won't be perfect on every transcript (it's regex-based, not a language model), but it's fast, free, and gets you 80% of the way there without sending your meeting notes to anyone. The `--ai` flag exists for the remaining 20% when you want it.

## License

MIT
