# Taking an exam

What happens from picking a certification to reading your score, what each
mode allows, and what is still there after you stop the simulator.

Start the simulator with `./sim up` (`.\sim.ps1 up` on Windows) and open
<http://localhost:8080>. [Install](install.md) has the steps before that.
Everything below happens in the browser.

## The screens, in order

### 1. Exams

Pick a certification. Each card shows the duration, how many questions an
attempt draws, the passing score and whether the exam is hands-on or multiple
choice.

One exam is loaded at a time. Choosing another one asks first, then rebuilds
the environment: a few minutes for a hands-on exam, a few seconds for a
multiple-choice one. Your history is not affected. You cannot switch while an
attempt is running.

### 2. Mode

Choose Training, Mastery or Exam. The [table below](#modes) compares them, and
the mode cannot change once the attempt starts.

On this screen you can also narrow the draw to some curriculum domains. A
narrowed draw is practice, not a full exam: it is graded, but it is never
reported as a pass and does not count toward your Kubestronaut path. Some
multiple-choice exams also let you pick the language here.

### 3. Preparing and ready

A hands-on exam first sets up the drawn tasks on the cluster, which takes a
few minutes, and then waits on a ready screen. Nothing is timed yet. The clock
starts when you press **Start the clock**. Training has no clock, so the button
reads **Start**.

A multiple-choice exam starts at once.

### 4. The exam

On a hands-on exam you have a countdown, the question panel and a Linux desktop
in the browser. The terminal is already open: `ssh` to the instance the question
names and solve it with `kubectl`. Firefox on that desktop is limited to a
documentation allowlist. Click a value in the question, such as a name or an
image tag, to copy it.

On a multiple-choice exam you pick your answer in the question panel. It saves
at once, and you can change it until you submit or time runs out.

The clock runs on the server and cannot be paused. Press `?` for the keyboard
shortcuts. These are the ones used most:

| Key | Does |
|---|---|
| `[` and `]` | Previous and next question |
| `G` | Shows or hides the question grid |
| `F` | Flags the question for review |
| `?` | Lists every shortcut |

### 5. Submit

Press **Submit exam** when you are done (**Submit session** in Training). The
confirmation lists the questions you marked for review and the ones you have
not seen or answered, and takes you back to any of them. If the clock reaches
zero first, the attempt ends by itself. Either way the desktop locks and grading
starts.

### 6. Score

The score screen shows your percentage, pass or fail, a breakdown by domain
with the weakest first, and a verdict for every question. Open a verdict to see
what the grader checked and to read the full solution.

**New attempt** takes you back to the exam list. After a hands-on exam it first
wipes the cluster, the exam instances and the desktop. Files you saved on them
are gone, so copy out what you want to keep.

## Modes

| What | Training | Mastery | Exam |
|---|---|---|---|
| Clock | None | Shorter than the exam | The exam's duration |
| Hints and solutions while you work | Yes | No | No |
| Grade without ending the attempt | Yes | No | No |
| Kept in your history | No | Yes | Yes |

On a hands-on exam, Training also lets you reset one question to its starting
state, and open the documentation pages the question's author named, when there
are any.

The exact length of each clock comes from the exam's bank.
[The API page](api.md#attempt-modes) has the rules the server applies.

## Reviewing

Read the score screen before you press **New attempt**.

The **Progress** page lists every Mastery and Exam attempt with its exam, mode,
date, time and score, and shows your weakest domains. From there you can build a
drill from those domains, export the history to a file, import it back, or
erase it.

On your own machine, the history keeps a summary of each attempt. The verdicts
and solutions of an attempt are on the score screen only until the next one. A
[hosted deployment](hosting.md) keeps the full results, and you can open a past
attempt from Progress.

## What is kept

| Command | Current attempt | History |
|---|---|---|
| `./sim down`, then `./sim up` | Resumes where it was | Kept |
| `./sim reset` | Discarded, with the work on the cluster | Kept |
| `./sim purge` | Discarded | Kept |
| `./sim purge --all` | Discarded | **Deleted** |

Stopping the simulator does not stop the clock. The time it was down counts
against a timed attempt, and an attempt whose time ran out meanwhile ends when
you start the simulator again.

[The command reference](cli.md#choosing-between-down-reset-and-purge) says which command to use
when.

## Clipboard

| Direction | How |
|---|---|
| Question to desktop | Highlight text and press Ctrl+C or ⌘C |
| Any app to desktop | Copy, then return to the tab |
| Paste in the terminal | Ctrl+V, ⌘V, Ctrl+Shift+V, or right-click and Paste |
| Desktop to your computer | Chrome only. In Firefox, use the Clipboard panel |

Text that reaches the desktop is reduced to ASCII: an em dash arrives as a
hyphen and curly quotes arrive straight.

## Screen and device

A hands-on exam needs a desktop or laptop browser and a physical keyboard. The
app asks for a window at least 1024px wide, and below 768px it shows an
explanation with a button to continue anyway. A device with only a touch screen
cannot start one. Multiple-choice exams work on a phone.

The colour theme follows your system, and the header has a switch for light and
dark.
