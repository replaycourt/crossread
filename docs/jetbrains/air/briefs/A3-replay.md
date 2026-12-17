# A3: review the rollback-aware replay (Air CLI, Claude agent, read-only)

You review code you did not write. Tools: read and search only. Do not edit anything.

## Scope

- Facts about the feeds: `DATA.md` §2 (envelopes, rollback events, `revertedEventId`) and §3 (round timeline and
  clock); `SPEC.md` §4.1 (pipeline) and `docs/qa/pipeline-m0.md` / `docs/qa/pipeline-m1.md` (what the corpus runs
  found).
- Code: `pipeline/replay/replay.ts`, `pipeline/replay/events.ts`, their test `pipeline/replay/replay.test.ts`, and
  where the replay result is consumed in `pipeline/round/model.ts`.
- The tests use synthetic feeds in `tests/fixtures/`. There is no real match data in this folder; do not look for it.

## Questions

1. Reverts by id: is the event named by `revertedEventId` removed wherever it is (earlier round attempt, the
   pre-round buffer, another game of the series)? What happens when the id is unknown or reverted twice?
2. The fallback match (same base type, actor and target, latest earlier kept event in the same game): correct, and
   is it only used when the id is missing?
3. `game-!started-round` and `series-!started-game`: do they drop exactly the attempt or game, including events that
   arrive after the revert but belong to it?
4. Abandoned attempts without rollback events: dropping winnerless attempts, keeping the last attempt of a repeated
   round number, renumbering 1..N in feed order. Any order of events in which a real round is dropped or two attempts
   are merged?
5. Test gaps: which of 1–4 has no test in `replay.test.ts`? Propose the smallest synthetic test for each gap.

## Answer format

Markdown, no preamble. At most 10 findings, most important first. For each:
`### Fn: <title>` then **Severity** (bug / data-quality risk / test gap / doc only), **Where** (file:line), **Source**
(DATA or SPEC section and short quote), **Evidence** (a short code quote), **Fix** (one or two sentences).
End with `### Checked and fine`: one line per question 1–4 that you found correct, with the file:line that shows it.
Do not report style or naming. Say "not sure" where you are not sure.
