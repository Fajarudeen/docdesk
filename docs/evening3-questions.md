# Evening 3 test questions

Questions about `samples/brightfield-handbook.pdf`, with the answer the handbook gives and the part that holds it. The handbook is indexed as 4 overlapping parts (chunk_index 0 to 3, shown as part 1 to 4), so some facts sit in two parts. A good answer is short, matches the expected answer, and cites a source that holds the fact. These become the start of the evening 6 eval set.

| # | Question | Expected answer | Part(s) |
|---|---|---|---|
| 1 | How many days of annual leave do staff get, and how many can be carried over? | 25 working days plus public holidays; up to 5 days carried over, used by 31 March | 2 |
| 2 | What are the core working hours? | 10:00 to 15:00 Gulf Standard Time, Monday to Friday | 1 |
| 3 | How many days a week can I work remotely? | Up to three days a week | 1 |
| 4 | Is there a home office allowance? | 1,500 AED once, after probation | 2 |
| 5 | What is the limit for client meals? | 250 AED per person | 2, 3 |
| 6 | What is the yearly learning budget? | 4,000 AED; unused budget doesn't roll over | 3 |
| 7 | Can I fly premium economy? | Only on flights of six hours or more, with manager approval | 3 |
| 8 | How long is parental leave? | 16 weeks full pay (primary carer), 4 weeks full pay (secondary), within the first year | 2 |
| 9 | When do I need a doctor's note for sick leave? | From the third day in a row | 2 |
| 10 | What should I do if my laptop is stolen? | Report it to IT within 24 hours so it can be locked | 3 |
| 11 | How long is probation, and when are the check-ins? | Three months; check-ins at 30, 60 and 90 days | 4 |
| 12 | What is the dress code? | Not in the handbook: "I couldn't find that in the uploaded documents." with no citations | none |

## Results

Run of 2026-12-21, chunk size 1200 (the default), embeddings all-MiniLM-L6-v2, model from CLAUDE_MODEL.

**Retrieval (checked with `npm run search`, no Claude call):** for all 11 answerable questions the expected part ranks first. Because the handbook has only 4 parts, "top 6" returns all of them, so the rank is what matters. Smaller chunks were not tried because the right part is already first every time.

**Answers and citations: not run yet.** `ANTHROPIC_API_KEY` is empty and `ant auth login` has not been done, so `/api/ask` stops with "Could not resolve authentication method". Fill in Pass? and Cited after a run with credentials (`npm run ask -- "question"`).

| # | Retrieval | Pass? | Cited | Notes |
|---|---|---|---|---|
| 1 | ok: part 2 first (0.562) | not run | not run | |
| 2 | ok: part 1 first (0.594) | not run | not run | |
| 3 | ok: part 1 first (0.570) | not run | not run | |
| 4 | ok: part 2 first (0.400) | not run | not run | |
| 5 | ok: part 3 first (0.295), part 2 third | not run | not run | |
| 6 | ok: part 3 first (0.295) | not run | not run | |
| 7 | ok: part 3 first (0.352) | not run | not run | |
| 8 | ok: part 2 first (0.563) | not run | not run | |
| 9 | ok: part 2 first (0.400) | not run | not run | |
| 10 | ok: part 3 first (0.384) | not run | not run | |
| 11 | ok: part 4 first (0.648) | not run | not run | |
| 12 | ok: best score only 0.121, as expected for a topic not in the handbook | not run | not run | |
