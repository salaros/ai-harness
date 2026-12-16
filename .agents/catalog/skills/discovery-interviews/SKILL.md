---
name: discovery-interviews
description: Put user and stakeholder interviews on the record and weigh them against each other. Records one conversation as a file under docs/research/interviews/, and several records as a synthesis under docs/research/syntheses/, which a PDD, BRD, ADR or other document cites as its source. Use after talking to a user, customer or stakeholder; when someone pastes a transcript, call notes or a voice-memo dump; when a session that settled requirements should leave a record; or after a round of interviews, when someone asks what they add up to or what recurs across them.
---

# Discovery interviews

An interview that is not written down soon is remembered as the interviewer wished it had gone, and one interview is an anecdote: five that say the same thing unprompted are evidence. This skill does both halves. **Record** turns one conversation into one short file, with the other person's exact words kept, gaps marked honestly and surprises kept even when they fit no question. **Synthesize** reads several of those records and writes what they add up to: the themes that recur, how many people each rests on, the quotes that show it, what the themes mean and what to do about them.

Both files are **sources**, not stages of a document chain: a PDD, a BRD, an ADR or any other document names their paths on its `**Derived from:**` line.

| Mode | Input | Output |
| --- | --- | --- |
| Record | one conversation: a transcript, notes or the interviewer's memory | `docs/research/interviews/YYYY-MM-DD-<slug>.md`, dated by the conversation |
| Synthesize | two or more records on one topic | `docs/research/syntheses/YYYY-MM-DD-<slug>.md`, dated by the synthesis |

Pick the mode from what the user brings. Raw material from a conversation is Record. A question about what several interviews show is Synthesize, and any conversation it needs that is not yet on the record goes through Record first, since a synthesis quotes files, never memory. A dump covering several conversations is split and recorded one file each.

Before starting, read what the project already has: its document conventions (in `AGENTS.md`, `CLAUDE.md` or a docs guide, if any), its glossary, and the existing files under `docs/research/`. Where the project defines other folders or a checker, follow them over the defaults here.

Ask the user through the harness's question tool, a few items per round. If there is none, ask in plain text and wait for the answer.

## Interview kinds

- **user**: someone who has the problem: a customer, a prospect, an end user. Their records feed a PDD's evidence.
- **stakeholder**: someone who decides or pays: a sponsor, the product owner, the maintainer. A session that settles requirements or a decision, and that a later document will cite, is one.

Keep the two apart everywhere: a sponsor's belief about users is evidence about the sponsor.

Real names are allowed. Leave out anything the participant asked to keep off the record, and anything no later reader needs: contact details, health, finances.

## Record one interview

1. **Intake.** Gather the raw material (a transcript, notes, or the interviewer's dictated memory) and record its provenance, since later readers weigh a transcript above a recollection. Get the date, who the participant is and their role, and how the conversation came about. If there was a question list, get that too. Done when the header of the record template can be filled in.
2. **Sweep** the material in question order. For each question, write down what was answered, what was asked and not answered, or what was never asked, and never infer an answer that was not given. Then sweep again for everything that fit no question: off-script stories, the participant's own words for things, workarounds, emotional moments, commitments. Done when every question has one of the three outcomes and nothing interesting is left only in the raw material.
3. **Clarify** with the interviewer: ambiguous passages offered as "X or Y?", answers the notes compress past use, questions that are blank because they were not asked or were not written down, and once, "did anything surprise you that is not in these notes?". Mark what comes back as from memory. Done when no blank is unexplained.
4. **Write** the file with the record template and show it to the user. Done when they confirm it says what happened.
5. **Hand off.** Name the document that will cite it: a PDD for user interviews, a BRD, TRD or ADR for a stakeholder session. Draw no conclusions in the record: one conversation is evidence, and weighing it against others is the job of a synthesis, or of the document that cites it when there is only one.

### Record template

```md
# Interview: <topic>

**Kind:** user | stakeholder
**Date:** YYYY-MM-DD
**Participant:** <name or label>, <role, segment, situation>
**Interviewer:** <who asked, and how, if an agent ran it>
**Context:** <how the conversation came about, and anything that colours the answers>
**Record:** <transcript | notes taken during the call | reconstructed from memory>

## Questions and answers

1. **<Question>** <One to three lines of answer, with "their key phrases" verbatim.>
2. **<Question>** Not asked.
3. **<Question>** Asked, no real answer: <dodged | did not know | ran out of time>.

## Also heard

- <What fit no question: verbatim where the words matter.>
- Surprise: <what surprised the interviewer, and what prompted it.>
- Commitment: <what the participant agreed to do next, if anything.>
```

## Synthesize several interviews

A later round of interviews gets a new synthesis that names the one it supersedes, rather than an edit that erases what the earlier one concluded. Recommendations in a synthesis are advice: the verdict belongs to the document that cites it and to the user who gives it. A recommendation the evidence does not carry is marked low confidence, not left out.

1. **Gather** every record under `docs/research/interviews/` on the topic, and the research question they were meant to answer. Done when every record is listed with a label (`P1`, `P2`, …), its kind and its date, and the question is one sentence.
2. **Tag** each record: mark every observation in it with a topic, in the participant's own words where the words matter. Done when nothing in any record's answers or "Also heard" is untagged.
3. **Group** the tags into themes (`TH-n`). A theme needs at least two participants; what one person said is a signal and is listed as one. Count each theme as "X of Y participants", count a participant who said the opposite as a contradiction rather than dropping them, and treat answers about "most people" as the speaker's view, as the records flag them. Done when every theme has a count, its contradictions and at least one verbatim quote per participant counted.
4. **Interpret.** Turn themes into insights (`IN-n`), each a sentence that says why, not what ("they re-key jobs because the two systems share no identifier", not "they mentioned re-keying"), citing the themes it rests on. Then recommendations (`REC-n`), each citing its insights, with a confidence of high, medium or low set by how many participants and how much contradiction lie under it. Done when every recommendation traces back to quotes.
5. **Clarify** with the user: themes that could be read two ways, a count that hangs on how one answer is read, a quote that sits in the wrong theme. Done when no theme depends on a reading the user has not seen.
6. **Write** the file with the synthesis template and show it to the user. Done when they confirm it says what the records say.
7. **Hand off** to the document it feeds, usually a PDD: its `**Derived from:**` line names this file, each evidence line names the theme it rests on (`EV-1: <what was observed> (docs/research/syntheses/<file>.md, TH-2)`), and its risks take the limitations. Say which question the interviews left open and who could answer it.

### Synthesis template

```md
# Synthesis: <topic>

**Date:** YYYY-MM-DD
**Question:** <what these interviews were meant to find out>
**Supersedes:** <an earlier synthesis, or none>

## Participants

| ID | Record | Kind | Who | Date |
| --- | --- | --- | --- | --- |
| P1 | docs/research/interviews/<file>.md | user | <role, segment, situation> | YYYY-MM-DD |

## Themes

### TH-1 <theme, in a phrase>

**Prevalence:** X of Y participants (P1, P3, P4); contradicted by P2

<Two or three sentences on what the theme is.>

- P1: "<verbatim quote>"
- P3: "<verbatim quote>"
- P2, against: "<verbatim quote>"

## Signals

- <What only one participant said, and who: worth another interview, not a theme yet.>

## Insights

- IN-1: <Why, in one sentence.> Rests on TH-1, TH-3.

## Recommendations

| ID | Recommendation | From | Confidence |
| --- | --- | --- | --- |
| REC-1 | <what to do or find out next> | IN-1 | high, medium or low, and why |

## Limitations

- <Who was not interviewed, what was not asked, what skews the sample, and what each gap would take to close.>
```

## Quality bar

- Facts, not interpretation, in a record. "We tried Asana and quit after two months" is a note; "Asana is too complex for them" is a conclusion for a synthesis or the document that cites it.
- Exact words kept where they carry meaning: what people call their work, the tool, the pain. A paraphrase of someone's vocabulary loses it, and a paraphrase is written as one, without quotation marks.
- Every quote in a synthesis can be found in the record its label points to.
- An answer about "most people" rather than the participant is recorded but marked as such, because it is evidence about the speaker, not the market.
- Every count is honest: "3 of 7" rather than "most", and the four who did not say it are part of the finding.
- Contradictions are kept. A theme with its dissent is stronger evidence than one with the dissent removed.
- User and stakeholder evidence are never pooled into one count.
- One conversation per record; a synthesis adds nothing the records left out.
- No invented interviews: a role-played or simulated conversation is not evidence, and no theme comes from general knowledge of the market, only from what the records hold.

## Credits

This skill copies no text. The record's method (one record per conversation, a section for what fits no question, blanks marked honestly, answers about "most people" flagged) is adapted from `asb-interview-debrief` by Jason Cohen, in [asmartbear/asb-skills](https://github.com/asmartbear/asb-skills), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); its list of what to capture follows `mom-test` from [wondelai/skills](https://github.com/wondelai/skills) (MIT). The synthesis's shape (participants, themes with prevalence and attributed quotes, insights that explain why, recommendations with a confidence each, limitations) is adapted from `discover-interview-synthesis` in [product-on-purpose/pm-skills](https://github.com/product-on-purpose/pm-skills), licensed [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0).
