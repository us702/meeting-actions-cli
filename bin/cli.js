#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const HELP = `meeting-actions - turn a raw meeting transcript into an action items list

Usage:
  meeting-actions <file>              Extract action items from a text file
  cat notes.txt | meeting-actions     Extract action items from stdin
  meeting-actions <file> --json       Output JSON instead of Markdown
  meeting-actions <file> --ai         Polish extraction with Claude (needs ANTHROPIC_API_KEY)

Examples:
  meeting-actions examples/sample-transcript.txt
  meeting-actions examples/sample-transcript.txt --json > actions.json
`;

const ACTION_VERBS =
  /\b(will|to|needs? to|should|must|is going to|going to|has to|plans? to|follow(?:s|ing)? up on|to-?do|action item)\b/i;

const NAME_PATTERN = /^([A-Z][a-zA-Z'.-]+(?:\s[A-Z][a-zA-Z'.-]+)?)\s*[:\-]?\s+/;

const DUE_PATTERNS = [
  /\bby\s+(next\s+\w+|this\s+\w+|end of (?:day|week|month)|eod|eow|eom|\w+day|\d{4}-\d{2}-\d{2}|[A-Z][a-z]+\s+\d{1,2}(?:st|nd|rd|th)?)\b/i,
  /\bdue\s+(next\s+\w+|this\s+\w+|\w+day|\d{4}-\d{2}-\d{2}|[A-Z][a-z]+\s+\d{1,2}(?:st|nd|rd|th)?)\b/i,
  /\b(today|tomorrow|asap)\b/i,
];

function splitIntoSentences(text) {
  return text
    .split(/\r?\n/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-Z])/))
    .map((s) => s.replace(/^[\s\-*•\d.)]+/, "").trim())
    .filter(Boolean);
}

function extractDueDate(sentence) {
  for (const pattern of DUE_PATTERNS) {
    const match = sentence.match(pattern);
    if (match) return match[1] ? match[1].trim() : match[0].trim();
  }
  return null;
}

function extractOwner(sentence) {
  const match = sentence.match(NAME_PATTERN);
  if (!match) return null;
  const candidate = match[1];
  const commonFalsePositives = new Set([
    "The",
    "We",
    "I",
    "He",
    "She",
    "They",
    "It",
    "Also",
    "Next",
    "This",
    "Action",
    "Note",
    "Todo",
  ]);
  if (commonFalsePositives.has(candidate)) return null;
  return candidate;
}

function cleanTask(sentence, owner) {
  let task = sentence;
  if (owner) {
    task = task.replace(NAME_PATTERN, "");
  }
  task = task.replace(/\s+/g, " ").trim();
  task = task.replace(/[.\s]+$/, "");
  return task;
}

function extractActionItems(text) {
  const sentences = splitIntoSentences(text);
  const items = [];

  for (const rawSentence of sentences) {
    const sentence = rawSentence.replace(/^action item\s*[:\-]\s*/i, "").trim();
    if (!ACTION_VERBS.test(sentence)) continue;
    if (sentence.length < 8 || sentence.length > 300) continue;

    const owner = extractOwner(sentence);
    const due = extractDueDate(sentence);
    const task = cleanTask(sentence, owner);

    if (!task) continue;

    items.push({
      owner: owner || "Unassigned",
      task,
      due: due || null,
    });
  }

  return dedupe(items);
}

function dedupe(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = item.task.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function toMarkdown(items, sourceName) {
  if (items.length === 0) {
    return `# Action Items\n\nNo action items detected in ${sourceName}.\n`;
  }
  const rows = items
    .map((i) => `| ${i.owner} | ${i.task} | ${i.due || "-"} |`)
    .join("\n");
  return `# Action Items (${sourceName})\n\n| Owner | Task | Due |\n| --- | --- | --- |\n${rows}\n`;
}

async function polishWithAI(rawText, items) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error(
      "Note: --ai requested but ANTHROPIC_API_KEY is not set. Falling back to heuristic extraction.\n"
    );
    return items;
  }

  const prompt = `You are cleaning up an action-item extraction from a meeting transcript.
Below is the raw transcript, followed by a heuristic first-pass extraction.
Return ONLY a JSON array (no prose, no markdown fences) of objects with keys
"owner" (string), "task" (string, imperative and concise), "due" (string or null).
Merge duplicates, drop anything that is not a real action item, and fix owner names using the transcript.

TRANSCRIPT:
${rawText}

HEURISTIC FIRST PASS:
${JSON.stringify(items, null, 2)}
`;

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-5",
        max_tokens: 1024,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!res.ok) {
      console.error(`AI polish failed (HTTP ${res.status}). Falling back to heuristic extraction.\n`);
      return items;
    }

    const data = await res.json();
    const text = data.content?.[0]?.text || "";
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      console.error("AI polish returned unexpected output. Falling back to heuristic extraction.\n");
      return items;
    }
    return JSON.parse(jsonMatch[0]);
  } catch (err) {
    console.error(`AI polish failed (${err.message}). Falling back to heuristic extraction.\n`);
    return items;
  }
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--help") || args.includes("-h")) {
    process.stdout.write(HELP);
    return;
  }

  const useJson = args.includes("--json");
  const useAI = args.includes("--ai");
  const file = args.find((a) => !a.startsWith("--"));

  let rawText;
  let sourceName;

  if (file) {
    const filePath = path.resolve(process.cwd(), file);
    if (!fs.existsSync(filePath)) {
      console.error(`File not found: ${file}`);
      process.exit(1);
    }
    rawText = fs.readFileSync(filePath, "utf8");
    sourceName = path.basename(file);
  } else if (!process.stdin.isTTY) {
    rawText = fs.readFileSync(0, "utf8");
    sourceName = "stdin";
  } else {
    process.stdout.write(HELP);
    process.exit(1);
  }

  if (!rawText.trim()) {
    console.error("Input is empty.");
    process.exit(1);
  }

  let items = extractActionItems(rawText);

  if (useAI) {
    items = await polishWithAI(rawText, items);
  }

  if (useJson) {
    process.stdout.write(JSON.stringify(items, null, 2) + "\n");
  } else {
    process.stdout.write(toMarkdown(items, sourceName));
  }
}

main();
