# Decision log

Choices made with the owner. Do not reverse them without asking him.

| Date | Decision | Why |
|---|---|---|
| 2026-11 | Single self-contained HTML file, no libraries, plain JS | Works offline, from a phone's file manager, hostable anywhere; owner wants a DIY interface he controls |
| 2026-11 | Rebuild an even time axis at the sensor rate; shade dropouts | Phone app stamps bursts, not samples |
| 2026-11 | Typed recording name used exactly (no “WitMotion_” prefix) | Owner's request |
| 2026-11 | Files go directly into the chosen folder (no WitMotion subfolder) | Owner's request |
| 2026-11 | “Up” from still stretches anywhere in the recording, not the first seconds | Owner: “I will be moving for sure”; fixed a window-start bug |
| 2026-11 | Advice: stand still 1–2 s in every recording | Needed for “up” and velocity anchors |
| 2026-11 | Ankle rule is the page's own design, not Schmidt 2016 | Better on the dataset; Schmidt not reproducible |
| 2026-11 | Lower-back contact: Original free-fall rule default; Benson 2019 kept as an option | Benson unstable on waistband data |
| 2026-11-17 | Lower-back “Linear formula” as a separate button, Original stays default | Owner asked for two distinct buttons; formula reads 190 ms on his run, which he finds too high |
| 2026-11 | Thigh Range = top minus the immediately previous low | Owner's definition |
| 2026-11 | Squat: “bar off the shoulders”, not jump squat | Owner: the bar lifts from the shoulders through its speed at the end |
| 2026-11 | Squat depth threshold adjustable like the step threshold | Owner's request |
| 2026-11 | Snatch: controlled lowering, bar not dropped | Owner's description of how they lift |
| 2026-11-18 | Jump squat as its own setting; Squat (with “bar off the shoulders”) unchanged | Owner's request; his squat files are squats with the bar lifting off, not jump squats |
| 2026-11-18 | Jump squat load: the existing Load field, notes explain bar + plates (bar power) vs bar + body mass (system power); no body-mass field | Owner's request: add one only if he asks |
| 2026-11-18 | Analysis mode button “Bar” renamed “Lifting” (internal name still `bar`) | Owner's request |
| 2026-11-18 | Leg press button renamed “LPSS”: the rule is push and release only, not valid for a full-range press | Owner asked; checked that release detection needs the force to drop to zero |
| 2026-11-18 | LPSS peak RFD over 10 ms instead of 20 ms | Owner's request |
| 2026-12-06 | “Linear formula” contact button stays out of the page (removed by commit 28a5eaf; the formula's code and help text remain) | Owner confirmed when asked after the Jump squat restore; do not re-add it unless he asks |
| 2026-11 | Leg press force only with the sensor on the pad; warn otherwise | Leg sensors turn with the limb and move far less than the pad |
| 2026-11 | Velocity/Displacement in Up, Forward, Side with switchable horizontal axes; 3D view with velocity arrow | Owner's request |
| 2026-11 | Every panel can be hidden; choice remembered | Owner's request |
| 2026-11 | GPL-3.0 licence suggested | Benson port derives from GPL-3.0 REID code |
| 2026-11 | Athlete accounts: not started | Owner wants to think about what is needed first |
