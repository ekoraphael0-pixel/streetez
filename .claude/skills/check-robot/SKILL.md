---
name: check-robot
description: Checks whether the StreetEZ robot (GitHub Actions "Collecte des sorties") really collected the events - fresh data, each French region, each world source, photos, and failures hidden inside green runs - then explains each problem in plain words. Use it when the user asks if the robot, the collection, the data or a source works ("le robot a tourné ?", "check the robot", "pourquoi il n'y a rien à Lyon ?", "where did the events go?"), or wants the weekly health check. Not for publishing code (ship-version), and not for choosing events to post (weekend-post).
---

# Check the robot

A green tick on GitHub only means the robot reached the end. When a region or a source fails, it keeps the old data and still goes green. So read what happened inside.

## Steps

1. Run `python3 .claude/skills/check-robot/scripts/check_robot.py` (read only, about 20 s). For a longer view, add `--runs 10`.
2. For each PROBLEM, look for the cause in the code or the run log. Say "proven" only if you saw it happen or reproduced it. Otherwise write "cause not known yet" and what would settle it.
3. For TO WATCH, say if a normal reason fits the dates (after a holiday, many events end at once). Keep it as a possible reason, not a fact.
4. If the user asked about one place, answer that first, with the number of events found there. Remember the app has a second supply: it asks OpenAgenda live, within the chosen radius (10 km by default). The robot says nothing about that part, so say if you could check it or not.
5. Report with the template. Stop there.

## Report

```
One sentence: does it work, yes or no, and what matters most.

| Problem | Since | What people see in the app | Cause | Fix I propose |

To watch: ...
Want me to fix <first problem>?
```

## Rules

- Change no code, don't restart the robot, don't edit `docs/data`. Propose the fix and wait. (user)
- Every number comes from the script or a log you opened. If the logs could not be read, say it first: hidden failures were not checked. (user)
- "Since" is what you saw ("all 4 runs I opened"), never a guessed date.
- Plain words. "No events in Mayotte", not "ValueError in fetch_region".

## Examples

Good: "The robot runs, but Guyane and Mayotte get no events: their download fails in all 4 runs I opened."
Good: "France has 17 % fewer events than usual. Many end on 31 December, which may explain it. Check again in two days."
Bad: "All runs are green, everything works." Nobody looked inside.

The alert limits at the top of the script (9 h, 60 %) are starting values, not the user's. If one cries wolf, propose a new value.

Test it: run the script. It must say how many logs it opened.
