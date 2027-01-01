---
name: learn-correction
description: Turns a correction from the user into a lasting improvement of the right StreetEZ skill, shown as a diff and applied only after their OK. Use it every time the user corrects or rejects something Claude did in this project ("non, pas comme ça", "I told you not to", "too long again", "tu as encore inventé l'heure"), edits Claude's text by hand, or says to remember something for next time ("retiens", "from now on"). Fix the immediate problem first, then use it. Not for a change of mind about the product ("make the button blue instead").
---

# Learn from a correction

The user should never have to say the same thing twice.

## Steps

1. Fix what they complained about first. That is what they are waiting for.
2. Find the skill at fault:

| The correction is about | Skill |
|---|---|
| publishing, release name, changes not asked for in a release | ship-version |
| the robot report, a false alarm, a missed failure | check-robot |
| a post: choice of outings, caption, a wrong fact | weekend-post |
| a text inside the app | app-text |

3. Is it a rule for next time, or only for this case? If you can't tell, ask that one question.
4. Write the smallest change that would have prevented it. Sharpen an existing rule before adding one. If a wrong fact slipped through, change the step that should have caught it. If the wrong skill fired, or none, change the `description`.
5. Show the change as a diff, with the user's words above it. Ask "OK to save this?" and stop.
6. After the OK: edit the file, add a line to that skill's CHANGELOG.md, and redo the task that went wrong with the new version. Show before and after.

No skill at fault? If it applies to all work, propose a line in CLAUDE.md. If it is a task that keeps coming back, propose a new skill. Same diff, same OK.

## Changelog line

`2027-01-05 | "trop de hashtags" | max 3 hashtags -> none`

## Rules

- No file changes before the OK, not even a typo. (user)
- Keep the user's words in the changelog. Don't extend a rule to things they didn't mention: "no emoji in posts" says nothing about the app. (user)
- If you had to choose a number or a detail yourself, say so, and mark it "(starting value)", not "(user)".
- Two rules that disagree: show both and ask which one wins.
- A SKILL.md stays under 70 lines. If it grows past that, propose what to cut.
- No names, places or private details in these files: the project is public.

## Examples

Good: "You said 'still too long'. app-text already says 'two sentences at most'. I propose: 'one sentence, a second only if the person must do something'." It sharpens the rule that failed.
Good: "That hour was wrong because the listing had none and I filled it in. I propose to make step 4 of weekend-post compare each hour with the table." It fixes the step, not only the post.
Bad: "Noted, I'll be careful next time!" Nothing is saved, so it will happen again.

Test it: say "the last caption was too long" and check that a diff appears and no file changes.
