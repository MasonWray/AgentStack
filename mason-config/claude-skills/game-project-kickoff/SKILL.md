---
name: game-project-kickoff
description: Set up a new game project for clean, well-directed development by agents or humans. Turns a pitch into design docs, reviews them with the developer one at a time, settles open design questions, writes a risk-first roadmap, then audits and settles the technical foundation. Use this whenever Mason starts a new game, has a game idea to turn into a plan, says "let's create documentation for this title", wants a game design doc or spec, wants to scope or plan a game, or wants to get a fresh game repo ready for coding agents, even if they don't say "skill" or "kickoff". Also use it to bring an early game repo with thin docs up to this standard. Not for creating the engine project itself (new-unity-project does that), and not for adding one feature to a game that is already well documented.
---

# Game project kickoff

Take a game from a pitch to a repo that agents or humans can build from without guessing. The output is a set of docs where every decision has a clear status and owner, a build order that tests the riskiest idea first, and a technical foundation that has been thought through and, where possible, proven on the real machine.

The conversation is as much the product as the documents. The developer shapes every section by reacting to it, and ideas they'd never have written down come out when they react to something concrete. So the job is to put good drafts and clear choices in front of them, one at a time, and write down what they decide.

## How to run the conversation

These habits matter in every phase.

**One thing per message.** One doc summary or one question, then stop and wait. Don't line up several docs or questions in a single message, even when asked to "go through them": the developer wants to react to each before seeing the next, and a wall of summaries makes that impossible. Number the progress ("Open question 3 of 15") so they can see the end.

**Bring a recommendation.** For each choice, give two to four realistic options with their real tradeoffs, say which you'd pick, and say why. Being asked to choose among unweighted options is more work than reacting to a position.

**Only the developer locks things.** The status of each decision is what lets later agents know what they may change. Their stated decisions are Locked. Everything you came up with is Proposed or Open, however confident you are. See `references/doc-set.md`.

**Write it down immediately.** After each answer, update every doc it touches, commit, push, and only then raise the next item. The conversation can stop at any point and the docs should be current when it does.

**"No for now" gets a home.** When something is wanted later, put it under Reserved for later with a note on how to keep it possible (a field set to zero, a pluggable content type). This is how a small scope stays small without closing doors.

**Hold references loosely.** Record how sure the developer is about each reference game. "I've only seen demos" and "I've never heard of those" belong in the docs, so nobody treats a guess as a commitment. References describe feel, and the game stays original: no copied names, art, UI or levels.

**Catch ideas as they appear.** When a new mechanic comes up in passing, record it and carry on. If the developer asks whether something is true, answer honestly even when the answer is "not quite", and keep the idea if it's good. A real system plus a deliberate twist is a fine design.

**When the framing changes, sweep.** If the developer rejects a core concept, rewrite the affected doc rather than patching it, then search every doc for the old terms. Old framing surviving in a corner misleads the next agent.

**Be straight about scope.** Say so when the design has grown past what the team can build. Say what a choice costs even when the developer picks the expensive option, once, then build it into the docs without relitigating it.

**Prove what can be proven.** If an answer depends on a fact you can check, check it: run the tool, read the official pricing page, read the license. Report failed attempts plainly, including when the failure was your own script. Cite sources for anything you looked up.

**Write for a person reading quickly.** Plain words, short summaries, jargon explained the first time. Follow the developer's locale and git rules from their `CLAUDE.md`.

## The phases

If you're resuming, read `docs/decisions.md` and the git log to find where things stand.

### 1. Orient

Read the repo before writing anything: engine and version, installed packages, what exists so far, and how sibling projects write their docs. Then get the pitch, the games it should feel like, and who is building it.

Ask early about team size, budget and art ability if you don't know them. They reshape almost every later recommendation.

If the developer is reaching for a reference they can't name, suggest candidates, and say what each one is a reference for.

### 2. Draft the docs

Read `references/doc-set.md` and write the whole set in one pass on a new branch, then open a pull request. Don't interview first. A complete draft gives the developer something concrete to react to, and that's what surfaces what they actually want. Mark gaps as Open with a recommendation.

Close by saying what you assumed, and offer to start the review.

### 3. Review the docs, one at a time

Work through them in order: agent guide, vision, glossary, architecture, then each gameplay doc. Save the decisions register for the end, since most of it derives from the others. For each doc:

1. Re-read it from disk. It has probably changed, and this is how you catch leftovers.
2. Give a brief but complete summary: every section, in plain language.
3. Add "calls you may want to weigh in on": the two to four choices you made that the developer is most likely to care about, including what's missing.
4. Flag anything contradicting a decision already made, and propose the fix.
5. Stop. Apply their tweaks, commit, then present the next doc.

### 4. Settle the open questions

Go through the Open list in order, one at a time, with options and a recommendation.

Skip any that genuinely can't be answered yet, and say what will answer them (a playtest, a stress test). But look under anything marked "decide later": there's often a design choice hiding beneath the number. "Tune day length later" concealed whether the game needed two clocks, and that couldn't wait.

Questions that follow from an answer get added to the list.

### 5. Write the roadmap

Offer this once the design is settled, since agents need to know what to build first. The rule is **prove the riskiest idea first**: find the part no existing game has solved for you to copy, and build toward it before the well-understood systems.

Write milestones with what each contains and when it's done. Add **gates**, which are questions only a person can answer by playing the build, with the instruction to stop and rethink on a no. Say what to cut first if scope shrinks.

When presenting it, point out what the developer might want to check: anything they care about that lands late, how long the game will look rough, and that you've given no time estimates because you don't know their hours.

### 6. Audit the technical foundation

Read `references/technical-audit.md`, then re-read the docs looking for what's ambiguous or quietly contradictory. Answer whether it's worth doing (it nearly always is) and list the gaps grouped by when each starts to matter. Then take them one at a time.

Most are technical defaults the developer can wave through, so present a short numbered list of defaults with reasons and ask for approval as a set. Call out the few that are really design choices and give those proper options.

Settle how agents will verify their work first, and test it for real before recommending it. If the engine is Unity, read `references/unity.md`.

### 7. Finish

Sweep every doc for stale terms, broken links and spelling. Report the final counts of locked, proposed, reserved and open decisions, and say what will answer each remaining open one. Be honest about which technical choices have only been reasoned about, not tested. Refresh the pull request description, ask whether to merge, and name the first milestone.

Once it's merged, the kickoff session can become the game's coordinator. It stays in the main checkout and starts the first milestone's session in its own worktree, following the session rules in `references/doc-set.md` under `docs/agent-workflow.md`.
