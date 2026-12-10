# Content contract (shared by all agents)

## Cards: `content/<subject>/cards/chNN.json`
JSON array. Each card:
```json
{
  "id": "p2-ch01-001",
  "subject": "P2",
  "chapter": 1,
  "section": "A",               // CIMA syllabus section A|B|C|D
  "topic": "Activity-based costing",
  "type": "mcq",                // mcq | multi | numeric | truefalse
  "difficulty": 2,              // 1 easy, 2 exam-standard, 3 hard
  "question": "English, exam style. Use \n for line breaks. Data tables as Markdown.",
  "options": ["A text", "B text", "C text", "D text"],   // mcq/multi/truefalse (truefalse: ["True","False"])
  "answer": [1],                // mcq/truefalse: one index; multi: several indexes; numeric: [number]
  "tolerance": 0,               // numeric only: accepted absolute gap (rounding)
  "unit": "$",                  // numeric only, optional
  "explanation_en": "Why the answer is right, short (2-4 sentences). For numeric: the working step by step.",
  "explanation_fr": "Explication courte en français, mêmes idées.",
  "question_fr": "Traduction française fidèle de question (mêmes chiffres, mêmes tableaux Markdown). Termes techniques : terme FR puis terme EN entre parenthèses la première fois, ex. « coût d'opportunité (opportunity cost) ».",
  "options_fr": ["Traduction de chaque option, même ordre"],   // absent for numeric; truefalse: ["Vrai","Faux"]
  "trap": "Optional: the classic wrong answer and why students pick it (FR)."
}
```
Rules: original wording only, never copy Kaplan questions verbatim (copyright). Change numbers, names, contexts.
Mix per chapter (~25 cards): ~50% mcq, ~15% multi, ~25% numeric, ~10% truefalse. Distractors must be plausible (common calculation mistakes).

## Fiches: `content/<subject>/fiches/chNN.md`
Markdown, frontmatter `title`, `chapter`, `section`. Sections: `## Key ideas` (EN bullets + FR gloss), `## Formulas` (code/LaTeX-free plain text), `## Worked example` (original numbers), `## Exam traps`, `## Glossary EN → FR`. Max ~2 screens on phone.
