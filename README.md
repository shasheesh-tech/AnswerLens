# AnswerLens

A transparency layer prototype for inspecting AI-generated answers and their visible source links.

## Purpose

AnswerLens helps users inspect an AI-generated answer alongside the visible source links provided with it:
- Main claims in the answer
- Which visible sources appear to support each claim
- Source types (e.g., official, independent, academic, commercial)
- Agreement, independence, and recency signals
- Visible interests or affiliations that could affect framing
- What remains uncertain and what to check next

## Scope & Limitations

- Analyzes only the pasted answer and the visible source links provided.
- Cannot observe hidden AI searches, internal reasoning, or unshown sources.
- Distinguishes verified information from heuristics, assumptions, and demo data.
- Presents plain-language evidence and influence signals rather than a single trust score or truth verdict.

## Planned Modules

1. **Module 1 (`src/modules/answer-input`)**: Answer and source input
2. **Module 2 (`src/modules/claim-breakdown`)**: Claim breakdown
3. **Module 3 (`src/modules/source-context`)**: Source cards and source context
4. **Module 4 (`src/modules/evidence-checks`)**: Evidence and influence checks
5. **Module 5 (`src/modules/summary-report`)**: Summary report
6. **Module 6 (`src/modules/demo-example`)**: Prepared demo example and presentation polish

## Running Locally

Requires Node.js >= 20 (no external dependencies required).

```bash
npm start
```

*(Note: The UI entry point `index.html` and feature modules will be added in upcoming steps.)*
