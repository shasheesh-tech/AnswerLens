# AnswerLens

A transparency layer prototype for inspecting AI-generated answers and their visible source links.

## Purpose

AnswerLens helps users inspect an AI-generated answer alongside the visible source links provided with it:
- Main claims in the answer (grouped and editable)
- Source cards and context for each visible URL
- Claim-by-claim evidence relationships, caveats, and visible framing/interest signals
- A structured summary report with local PDF and Word (`.docx`) export

## Scope & Limitations

- Analyzes only the pasted answer, visible source links, and retrieved public HTML metadata summaries available to the app.
- Cannot observe hidden AI searches, internal reasoning, or undisclosed sources.
- Distinguishes retrieved metadata, local heuristics, demo fixtures, and unavailable content.
- Presents plain-language evidence and influence signals rather than a single trust score or truth verdict.

## Implemented Modules

1. **Module 1 (`src/modules/answer-input`)**: Answer and source URL input with validation
2. **Module 2 (`src/modules/claim-breakdown`)**: Local topic-grouping claim extractor with editable claims and labels
3. **Module 3 (`src/modules/source-context`)**: Server-side public HTML metadata lookup (`POST /api/source-metadata`) and cautious source-type estimation
4. **Module 4 (`src/modules/evidence-checks`)**: Claim-to-source relationship assessment, caveats, and visible influence signals
5. **Module 5 (`src/modules/summary-report`)**: Presentation summary report with local print-to-PDF and Word (`.docx`) export
6. **Module 6 (`src/modules/demo-example`)**: Prepared heat-pump water-heater demo walkthrough with offline/unavailable-link fallback

## Running Locally

Requires Node.js >= 20 (zero external dependencies required).

```bash
npm start
```

Open `http://127.0.0.1:3000` in your browser.

## Running Tests

```bash
npm test
```
