# Retrieval eval

Run 2026-12-21. Top 6 chunks per question, 12 questions from docs/evening3-questions.md.
The handbook has only a few parts, so "in top 6" is easy to hit; the rank of the right part is the sharper number.

| Mode | Right part in top 6 | Right part ranked first | Mean rank of right part |
|---|---|---|---|
| hybrid (vector + full-text) | 11/11 (100%) | 11/11 (100%) | 1.00 |
| vector only | 11/11 (100%) | 11/11 (100%) | 1.00 |

| # | Question | Right part(s) | Hybrid rank | Vector rank |
|---|---|---|---|---|
| 1 | How many days of annual leave do staff get, and how many can be carried over? | 2 | 1 | 1 |
| 2 | What are the core working hours? | 1 | 1 | 1 |
| 3 | How many days a week can I work remotely? | 1 | 1 | 1 |
| 4 | Is there a home office allowance? | 2 | 1 | 1 |
| 5 | What is the limit for client meals? | 2, 3 | 1 | 1 |
| 6 | What is the yearly learning budget? | 3 | 1 | 1 |
| 7 | Can I fly premium economy? | 3 | 1 | 1 |
| 8 | How long is parental leave? | 2 | 1 | 1 |
| 9 | When do I need a doctor's note for sick leave? | 2 | 1 | 1 |
| 10 | What should I do if my laptop is stolen? | 3 | 1 | 1 |
| 11 | How long is probation, and when are the check-ins? | 4 | 1 | 1 |
| 12 | What is the dress code? | none | n/a | n/a |

Question 12 is not in the handbook: its best chunk scores 0.085, the weakest answerable question's best chunk scores 0.256.
