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

## Lessons (interactive learning path): `content/<subject>/lessons/chNN.json`
Duolingo-style path. One file per chapter, 3-6 lessons per chapter, each ~5 minutes, unlocked in order.
```json
{
  "subject": "P2", "chapter": 5, "section": "B",
  "title": "The investment decision-making process", "title_fr": "Le processus de décision d'investissement",
  "lessons": [
    {
      "id": "p2-ch05-l1",
      "title": "NPV in 5 minutes", "title_fr": "La VAN en 5 minutes",
      "objective_fr": "Savoir calculer et interpréter une VAN.",
      "minutes": 5,
      "steps": [ /* 8-14 steps, in this order of intent: */ ]
    }
  ]
}
```
Step types (field `type`):
- `pretest`: one question BEFORE teaching (students may fail; that is the point). Same question fields as a card (`qtype` = mcq|multi|numeric|truefalse, `question`, `question_fr`, `options`, `options_fr`, `answer`, `tolerance`, `unit`, `explanation_en`, `explanation_fr`).
- `concept`: one idea, one screen. `title`, `title_fr`, `body_md` (EN, ≤ 90 words, Markdown, may contain a small table), `body_fr_md` (FR), optional `key_terms`: [{"en","fr"}], optional `analogy_fr` (everyday analogy).
- `check`: immediate retrieval question on the concept just seen (same question fields as `pretest`).
- `worked`: step-by-step calculation with fading. `title`, `title_fr`, `context_md`, `context_fr_md`, `rows`: [{"label","label_fr","formula","value": number,"unit","explain_fr","blank": bool,"tolerance": number}]. First worked example of a lesson: all `blank:false` (watch). Next: some `blank:true` (student fills the value). Values must be exact and consistent.
- `case`: mini business scenario ("You are the management accountant at ..."), `scenario_md`, `scenario_fr_md`, then question fields as `check`.
- `recap`: `bullets_en`, `bullets_fr` (3-5 bullets), optional `trap_fr`.
- `quiz`: final 3 questions: `questions`: [question objects as `check`].
Rules: original wording only (no Kaplan copy), numbers verified with python3, English is primary (exam language) with full French support.
