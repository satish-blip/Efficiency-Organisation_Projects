<!-- Written by actuarial-flow-studio/scripts/guide.mjs. Change src/studio/guide/content.ts there, then run: npm run docs -->

# How to use Flowcharts in Sundial

The same guide is in Sundial: open **Flowcharts** and press **How to use**, or press the book in the top bar of a flowchart. For the app on its own, see [How to use Flow Studio](../../actuarial-flow-studio/docs/user-guide.md).

- [Start here](#start-here)
- [Build one together](#build-one-together)
- [The eight kinds of step](#the-eight-kinds-of-step)
- [What a step can hold](#what-a-step-can-hold)
- [Put people on steps](#put-people-on-steps)
- [Arrows and dots](#arrows-and-dots)
- [Groups, frames and swimlanes](#groups-frames-and-swimlanes)
- [Variables and formulas](#variables-and-formulas)
- [Move around and tidy up](#move-around-and-tidy-up)
- [Find something](#find-something)
- [Checks](#checks)
- [Versions and undo](#versions-and-undo)
- [Present and comment](#present-and-comment)
- [Files: export and import](#files-export-and-import)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Questions](#questions)

## Start here

A flowchart is made of steps, and arrows between them. Everything else is there to help you with those two.

1. Open **Flowcharts** in Sundial’s menu, or press G and then X.
2. Press **New** for an empty canvas, or choose one of the examples under it.
3. Double-click the canvas, type a name and press Enter. That is your first step.
4. Press on the dot at its right, pull into empty space and let go. That is the second one, already joined.

![Moving picture. Add a step and pull the next one out of it: Double-click where the step should go. Type its name and press Enter. Press on its dot… …pull into empty space, and let go. The next step is there, already joined. Type its name.](../../actuarial-flow-studio/docs/images/film-quick.svg)

There is no Save button. Every change is saved in Sundial as you make it, and is part of your backups.

### The parts of the screen

![Picture: Start here](../../actuarial-flow-studio/docs/images/map.svg)

1. The **name** of the flowchart. Click it to change it.
2. The **kinds of step**. Click one to add it, or drag it onto the canvas.
3. The **canvas**. Drag it to look around.
4. The **details** of whatever you clicked. The button at the right end of the top bar hides or shows this pane.
5. The **map**. Drag in it to move. The buttons under it zoom and fit everything on the screen.
6. The **panel** at the bottom, for **Variables**, **Checks** and **Versions**.
7. **Find** looks for words in this flowchart.
8. **Present** shows it without the tools.
9. **Export** makes a file or a picture.
10. Undo, redo, two ways to use the mouse, **Tidy up** and **View**.

## Build one together

A small flowchart that uses every kind of step and every part of the editor: is this renewal priced high enough? Watch each part, then do it yourself.

### 1. Put down the steps

![Moving picture. Put down the steps: Data: where the numbers come from. Calculation: a formula or a model. Decision: a question with branches. Subflow: stands for another flowchart. Step: work that somebody does. Screen: a page that people see. Output: the result. Note: a remark on the canvas. It has no dots, so no arrows.](../../actuarial-flow-studio/docs/images/film-steps.svg)

1. Press **New**, then type `Renewal price check` in the name box at the top.
2. In the bar at the left, click each kind of step once, or drag it onto the canvas. You can also double-click the canvas and type a name.
3. Double-click a step to name it. Use the eight names in the picture.

### 2. Join them with arrows

![Moving picture. Join them with arrows: A decision gets one output for each answer. Name them under Ports. Press on the dot at the right of a step… …and pull it to the step that comes next. Do the same for the next one. Let go anywhere on the step. Do the same for the next one. Let go anywhere on the step. One output can lead to several steps, and several arrows can meet in one. Carry on until every step is joined. Carry on until every step is joined. Carry on until every step is joined. The arrows know what they join: branches are amber, calculations green.](../../actuarial-flow-studio/docs/images/film-arrows.svg)

1. Click **Above target?**. Under **Ports**, name its output `yes`, press **Add output** and name that one `no`.
2. Press on the dot at the right of a step and pull it to the next step.
3. Join them in this order: Claims and premium, Loss ratio, Above target?. From `yes` to Rate review, from `no` to Agree the price. Then Rate review, Agree the price, Quote screen, Renewal letter.

### 3. List the numbers

![Moving picture. List the numbers: Press Variables, then Add. Give it a key and a value. One row for each number that your steps share. An assumption is a variable too. In a % variable, 60 and 60% are the same. A variable can have a formula in place of a value. It is worked out for you.](../../actuarial-flow-studio/docs/images/film-variables.svg)

1. Press **Variables** at the top. Press **Add** for each row, and fill in the key, type and value.
2. `claims_paid` 620,000 and `premium` 1,000,000 are Currency. `target_ratio` 60% is a %.
3. Add two % variables with a formula in place of a value: `loss_ratio` is `= claims_paid / premium`, and `rate_change` is `= max(0, loss_ratio / target_ratio - 1)`.
4. The **Result** column shows 62% and 3.333%.

### 4. Say which step makes and uses them

![Moving picture. Say which step makes and uses them: Makes: the variables that come out of this step. Name a variable in the formula, and it counts as used here. Without a formula, pick the variables under Uses.](../../actuarial-flow-studio/docs/images/film-bind.svg)

1. Click **Claims and premium**. Under **Formula and variables**, choose `claims_paid` and `premium` at **Makes**.
2. Click **Loss ratio** and type the formula `loss_ratio = claims_paid / premium`. The two inputs appear at **Uses** on their own. Choose `loss_ratio` at **Makes**.
3. On **Rate review**, type `rate_change = max(0, loss_ratio / target_ratio - 1)` and choose `rate_change` at **Makes**.
4. On **Above target?**, choose `loss_ratio` and `target_ratio` at **Uses**. On **Agree the price**, choose `rate_change`.
5. Click the note, and type `target_ratio is agreed once a year.` in **Summary**.

### 5. Fill in one step

![Moving picture. Fill in one step: Summary: a line under the name. Status: how far it is. People: who does it. Team: which team it sits with. List: the parts of the work. Paste several lines to add them all. Notes and AI instructions stay in the panel. They go into the exports. Colours: a palette, or your own.](../../actuarial-flow-studio/docs/images/film-details.svg)

1. Click **Agree the price**. Everything about it is in the pane at the right.
2. Type a **Summary** and choose a **Status**.
3. Under **People**, type a name and press Enter. Fill in **Team**.
4. Open **List** and add two lines. Open **Notes** and **Instructions for an AI agent** and type in them.
5. Under **Colours and border**, choose another palette.

### 6. Label and style the arrows

![Moving picture. Label and style the arrows: Click an arrow to give it a label. Kind sets its colour. The legend can hide a whole kind. A Reference is only a link to look at. It does not count as a loop.](../../actuarial-flow-studio/docs/images/film-kinds.svg)

1. Click the arrow from `yes` and type the **Label** `Yes`. Give the other one `No`.
2. Click the arrow to Quote screen, and set **Kind** to Screen navigation. Set the one to Renewal letter to API / handoff, with the label `Send`, and tick **Show movement along the arrow**.
3. Pull an arrow from Renewal letter back to Claims and premium. Label it `Next year` and set **Kind** to Reference.

### 7. Group what belongs together

![Moving picture. Group what belongs together: Hold Shift and drag a box around some steps. Press Ctrl/⌘ G, and name the group. A group can also be a frame or a swimlane. It works the same way.](../../actuarial-flow-studio/docs/images/film-groups.svg)

1. Hold **Shift** and drag a box around Claims and premium and Loss ratio. Press **Ctrl/⌘ G** and name the group `Work it out`.
2. Group Above target?, Rate review and Agree the price as `Decide`, and set **Kind** to Frame.
3. Group Quote screen and Renewal letter as `Tell the customer`, and set **Kind** to Swimlane.

### 8. Tidy up

![Moving picture. Tidy up: It works, but it is untidy. Tidy up, Left to right: steps and groups move into place. Top to bottom suits a tall page. A lane per group shows who hands over to whom. Ctrl/⌘ Z takes you back to the one that you liked.](../../actuarial-flow-studio/docs/images/film-tidy.svg)

1. Press **Tidy up**, then **Left to right**.
2. Try **Top to bottom** and **A lane per group** too. Press **Ctrl/⌘ Z** to go back.

### 9. See what the checks say

![Moving picture. See what the checks say: A name in this formula is misspelt. Click a line in Checks to go to the step. Fix it there.](../../actuarial-flow-studio/docs/images/film-checks.svg)

1. Press **Checks**. It lists loops, names that match no variable, and steps that nothing leads to.
2. Try it: misspell `premium` in the formula of Loss ratio as `premum_net`. The button now shows a count. Press **Ctrl/⌘ Z** to put it right.

### 10. Try other numbers

![Moving picture. Try other numbers: Press Variables, then What if. The steps show their values. Try 750,000 claims. What moves is ringed, and nothing is saved.](../../actuarial-flow-studio/docs/images/film-whatif.svg)

1. Press **Variables**, then **What if**. A new column appears.
2. Type `750000` beside `claims_paid`. The loss ratio becomes 75%, and the rate change 25%.
3. Press **What if** again to stop. Your flowchart has not changed.

### 11. Keep a version

![Moving picture. Keep a version: Save a version before a big change. Compare with now: green was added, amber was changed. Go back to a version whenever you want. That can be undone too.](../../actuarial-flow-studio/docs/images/film-versions.svg)

1. Press **Versions**, type `First draft` and press **Save this version**.
2. Add a step or change one. Press **Compare with now** to see the difference.
3. Press the round arrow beside the version to go back to it.

### 12. Present it, and comment

![Moving picture. Present it, and comment: Present hides the tools. Click a step to read all of it. Write a comment. The step then shows how many are open.](../../actuarial-flow-studio/docs/images/film-present.svg)

1. Press **Present**. Drag to look around, and click a step to read it.
2. Write a comment under it. Tick the comment when it is settled.
3. Press **Esc** to stop presenting.

### 13. Take it with you

![Moving picture. Take it with you: The flowchart file holds everything, and opens in both apps. The AI agent file turns the flowchart into a specification. Excel has shapes that you can edit, and the lists. A picture for slides, a drawing that stays sharp at any size.](../../actuarial-flow-studio/docs/images/film-export.svg)

1. Press **Export** and choose what you need.
2. To open a **Flowchart file** again, press **Import** in the list of flowcharts, or drop the file on that page.

## The eight kinds of step

The kind sets the icon and the colour, and tells the reader what to expect. You can change it later under Type.

| Looks like | Kind | What it is for |
| --- | --- | --- |
| ![A Step step](../../actuarial-flow-studio/docs/images/step-process.svg) | **Step** | Work that a person or a system does.<br>Start its name with a verb: Agree the price, Load the file. |
| ![A Screen step](../../actuarial-flow-studio/docs/images/step-screen.svg) | **Screen** | A page or view that people see.<br>List what is on it. An arrow between two screens becomes Screen navigation. |
| ![A Calculation step](../../actuarial-flow-studio/docs/images/step-calculation.svg) | **Calculation** | A formula, a model or a rating step.<br>Type the formula. The variables in it are linked on their own. |
| ![A Decision step](../../actuarial-flow-studio/docs/images/step-decision.svg) | **Decision** | A question that splits the flow.<br>Give it one output for each answer, and label the arrows Yes and No. |
| ![A Data step](../../actuarial-flow-studio/docs/images/step-data.svg) | **Data** | Where information comes from or is kept: a file, table or database.<br>Set what it makes, so that every formula can be traced back to it. |
| ![A Output step](../../actuarial-flow-studio/docs/images/step-output.svg) | **Output** | What comes out: a report, a letter, a number for the board.<br>Set what it uses. Tracing then shows what is behind it. |
| ![A Note step](../../actuarial-flow-studio/docs/images/step-note.svg) | **Note** | A remark on the canvas, for whoever reads the flowchart.<br>It has no dots, because it is not part of the flow. |
| ![A Subflow step](../../actuarial-flow-studio/docs/images/step-subflow.svg) | **Subflow** | A step that has a flowchart of its own.<br>Keep the big picture on one page, and name the other flowchart in the summary. |

## What a step can hold

Click a step to see all of it in the pane at the right. Only the name is needed.

![Picture: What a step can hold](../../actuarial-flow-studio/docs/images/anatomy.svg)

| In the pane | What it is for | On the canvas? |
| --- | --- | --- |
| **Name** | What the step is called. | Yes |
| **Summary** | A line or two of explanation. | Yes |
| **Type** and **Status** | The kind of step, and how far it is. | Yes |
| **People** and **Team** | Who does it. | Yes |
| **Formula and variables** | What it works out, uses and makes. | Yes |
| **List** | Parts, fields or things to do. Paste several lines to add them all. | The first six |
| **Colours and border** | A palette or your own colours, the border and the corners. | Yes |
| **Ports** | The dots that arrows start from and lead to. | Yes |
| **Notes** | Background that would be too much on the canvas. | No |
| **Instructions for an AI agent** | How the step should be built. It goes into the AI agent export. | No |
| **Comments** | Questions and answers. | How many are open |

![Picture: What a step can hold](../../actuarial-flow-studio/docs/images/looks.svg)

- For your own colours, open **Custom colours** and pick them or type a code such as `#0f766e`. **Back to the standard look** clears them.
- A step grows to fit its text. Pull its edges to make it wider.
- Select several steps to change their status, people or colours together.

## Put people on steps

The people of your Team are ready to choose.

1. Click a step. Under **People**, start typing a name. Your Team comes first, and so does your own name.
2. Press Enter to put them on it. A step can have several people.
3. Somebody who is not in your Team? Type the full name and choose **Add a new name**. They are kept in this flowchart only.

- Select several steps, or click a group, to put somebody on all of them at once.
- To see the steps of one person, press **View**, then **Legend and people**, and click their name.
- If you change a name on the Team page, it changes in your flowcharts too.
- When you import a file, its people are matched to your Team by name. The others stay on their steps, and Sundial tells you who they are.
- Putting somebody on a step does not make a task in Sundial.

## Arrows and dots

An arrow goes from a dot at the right of one step to a dot at the left of another.

- Pull from a dot to a step to join them. Pull into empty space to add the next step.
- A dot can have many arrows. Several arrows between the same two steps run side by side.
- Add and name dots under **Ports**. A decision needs one output for each answer. Each dot can sit on any side.
- Double-click an arrow to type its label. Click it for everything else.

### Kinds

![Picture: Arrows and dots](../../actuarial-flow-studio/docs/images/arrows.svg)

The kind is chosen for you from the steps at both ends, and you can change it. In **View**, **Legend and people**, you can hide a kind to see the rest more clearly.

### Routes

![Picture: Arrows and dots](../../actuarial-flow-studio/docs/images/routes.svg)

- The line can be solid, dashed or dotted, thicker or thinner, in any colour, with a head at one end, both or none.
- **Turn around** swaps the direction. **Show movement along the arrow** makes it run.

## Groups, frames and swimlanes

Put a box around steps that belong together. The three kinds look different and work the same.

![Picture: Groups, frames and swimlanes](../../actuarial-flow-studio/docs/images/groups.svg)

- Select steps and press Ctrl/⌘ G. Ctrl/⌘ Shift G takes the group away and leaves its steps.
- Drag a step into a group or out of it. A group can sit inside another group.
- Moving a group moves everything in it. Deleting a group deletes the steps in it too.
- **Fit to steps** wraps the group tightly around its steps.

### Fold a group

![Moving picture. Fold a group: The small arrow on a group folds it. It becomes one card, and its arrows now lead to the card. Tidy up closes the gap. Click the arrow again to open the group.](../../actuarial-flow-studio/docs/images/film-fold.svg)

## Variables and formulas

A variable is a number or an assumption that several steps share. You change it in one place, and see everything that it reaches.

![Picture: Variables and formulas](../../actuarial-flow-studio/docs/images/variables.svg)

### What a variable has

| Column | What to put in it |
| --- | --- |
| **Key** | A short name for formulas: letters, numbers and \_, such as `loss_ratio`. If you rename it, every formula follows. |
| **Label** | The name in plain words. |
| **Group** | Your own heading, such as Data or Assumptions. |
| **Type**, **Value**, **Unit** | What sort of value it is, the value, and $ or years. |
| **Formula** | In place of a value, such as `= claims_paid / premium`. |
| **Result** | Filled in for you. If it cannot be worked out, it says why. |
| **Made by**, **Used by** | The step it comes from, and how many steps use it. |

### Types

| Type | Example | Good to know |
| --- | --- | --- |
| **Number** | `1.35` | Any number. 1,000,000 with commas is fine. |
| **%** | `60%` | 60 and 60% mean the same. |
| **Currency** | `620,000` | Put the sign in **Unit**, such as $ or £. |
| **Table / matrix** | `Factors by age` | The name of a table. It cannot be used in a formula. |
| **Yes / no** | `yes` | Yes counts as 1 in a formula, and no as 0. |
| **Text** | `Motor` | Words. They cannot be used in a formula. |
| **Formula** | `= a / b` | Worked out from other variables. Any numeric type can have a formula too. |

### What you can write in a formula

| Write | For | Example |
| --- | --- | --- |
| `+ - * / ^` | Add, take away, multiply, divide, to the power of | `= premium * (1 + trend) ^ 2` |
| `%` | A percentage | `= premium * 5%` |
| `= <> < > <= >=` | Compare. The answer is 1 or 0 | `= loss_ratio > target_ratio` |
| `if(a, b, c)` | b when a is true, otherwise c | `= if(age > 65, 1.2, 1)` |
| `and` `or` `not` | Join conditions | `= if(and(age > 65, claims > 0), 1.3, 1)` |
| `min` `max` `sum` `avg` | Of any number of values | `= max(0, loss_ratio - target_ratio)` |
| `round(a, 2)` | To 2 decimals. Without the 2, to a whole number | `= round(rate_change, 2)` |
| `abs` `sqrt` `pow` `exp` `ln` `log` | Size without the sign, square root, power, e to the power, natural log, log to base 10 | `= pow(1 + trend, years)` |

### Link variables to steps

- **Makes**: choose the variables that come out of the step.
- **Uses**: a key in the step’s formula is found on its own, and marked “auto”. So is a key with a \_ in the summary or notes, and any key in double braces, such as `{{premium}}`.
- You can also choose a variable under **Uses** yourself.

### Draw the arrows for me

![Moving picture. Auto-wire: These steps share variables, but no arrow says so. Auto-wire draws a dashed arrow from the step that makes a variable to each step that uses it.](../../actuarial-flow-studio/docs/images/film-wire.svg)

Press **Auto-wire** again after a change: it adds what is new and takes away what no longer holds. It never touches the arrows that you drew.

### See what depends on what

![Moving picture. Trace a variable: Which steps depend on claims_paid? Press Trace beside it: violet feeds it, green depends on it. The same for rate_change. Esc shows everything again.](../../actuarial-flow-studio/docs/images/film-trace.svg)

- **Trace** works for a variable and for a step. The button is in the Variables table and at the top of the pane.
- **Dependencies** lists what goes into each variable, and everything a change to it reaches. **Tree** shows the same from the assumptions down.

### Try other numbers

![Moving picture. Try other numbers: Press Variables, then What if. The steps show their values. Try 750,000 claims. What moves is ringed, and nothing is saved.](../../actuarial-flow-studio/docs/images/film-whatif.svg)

## Move around and tidy up

Place steps by hand, or let the editor do it.

![Moving picture. Tidy up: It works, but it is untidy. Tidy up, Left to right: steps and groups move into place. Top to bottom suits a tall page. A lane per group shows who hands over to whom. Ctrl/⌘ Z takes you back to the one that you liked.](../../actuarial-flow-studio/docs/images/film-tidy.svg)

- Scroll to zoom, and drag the canvas to move. On a trackpad, pinch to zoom. On a phone, use two fingers.
- Steps snap to the grid, and pink lines show when they line up with others. Hold Alt to place a step freely.
- Hold Shift and drag to select with a box, or choose the box tool in the top bar.
- With several steps selected, the pane has buttons to line them up and to space them out.
- **View** has the grid, snapping, the map and the legend.

## Find something

For a long flowchart: press Ctrl/⌘ F or the Find button, and type.

- Everything that matches stands out, and the view moves to the first one. Enter goes to the next, Shift Enter to the one before.
- It looks in names, summaries, lists, formulas, variables, people, teams, statuses, ports, notes, AI instructions, comments, groups and arrow labels. It says where the words are when you cannot see them on the step.
- **Search options** keep it to names only, one type, one status or one person. You can use them without typing anything: all steps that are Blocked, for example.
- If a step is inside a folded group, you are taken to the group.

Ctrl/⌘ K opens the list of commands. It also jumps to a step or variable by name, and can run anything in the editor: add a step, tidy up, export.

## Checks

The editor reads along while you work. The number on the Checks button is how many things to look at.

| It says | What to do |
| --- | --- |
| A name that is not a variable | Correct the spelling, or add the variable. |
| Variables depend on each other | Two formulas need each other’s result. Change one of them. |
| A formula cannot be read | It says what is missing, such as a bracket. |
| Loop | Steps lead back to themselves. If that is meant, send it back from a decision, or make the arrow a Reference. |
| Not connected to anything | Join the step, or make it a Note. |
| A decision goes back; a variable is not used | Only good to know. These are not counted. |

Click a line to go to the step or variable.

## Versions and undo

Undo is for the last few minutes. A version is for “as it was before the meeting”.

![Moving picture. Keep a version: Save a version before a big change. Compare with now: green was added, amber was changed. Go back to a version whenever you want. That can be undone too.](../../actuarial-flow-studio/docs/images/film-versions.svg)

- Compare shows what was added in green, changed in amber and removed in red. Moving a step does not count as a change.
- Undo goes back 200 changes. It starts afresh when you open the flowchart again. Versions stay, and travel in the flowchart file.
- With a flowchart open, Ctrl/⌘ Z undoes your changes in the flowchart. Your tasks and projects are left alone.

## Present and comment

Show the flowchart to others without the tools, and collect what they say.

![Moving picture. Present it, and comment: Present hides the tools. Click a step to read all of it. Write a comment. The step then shows how many are open.](../../actuarial-flow-studio/docs/images/film-present.svg)

- Nothing can be moved by accident while you present.
- Comments are kept in the flowchart. Tick one when it is settled: the count on the step then goes down.

## Files: export and import

One file opens in both apps. The other formats are for people who have neither.

![Picture: Files: export and import](../../actuarial-flow-studio/docs/images/apps.svg)

| Export | What you get | Use it for |
| --- | --- | --- |
| **Flowchart file (JSON)** | Everything, with versions and comments | Sending it to somebody, moving it between the apps, a backup |
| **For an AI coding agent (Markdown)** | The steps in order, with formulas, variables and your instructions | Giving it to Claude Code or another agent to build |
| **Excel** | The flowchart as shapes that you can edit, and lists of steps and variables | Working on it in a spreadsheet |
| **Picture (PNG)** | A high-resolution picture | Slides, email, chat |
| **Drawing (SVG)** | A drawing that stays sharp at any size | Documents and print |
| **Mermaid diagram** | The flowchart as text | GitHub, Notion and wikis |
| **Variables (CSV)** | The list of variables with what depends on them | A spreadsheet or a review of assumptions |

- To import, press **Import** in the list of flowcharts, or drop files anywhere on that page. Only flowchart files can be imported.
- If you already have the same flowchart, the file becomes a second copy. Nothing is written over.
- Files from the earlier Actuarial Flow Studio open too.
- To bring your flowcharts over from Flow Studio: there, open the **⋯** menu on a flowchart and choose **Export file**. Then import that file here.

## Keyboard shortcuts

On a Mac, use ⌘ where it says Ctrl.

| Keys | What they do |
| --- | --- |
| `G` then `X` | Open Flowcharts from anywhere in Sundial |
| `Ctrl F` | Find in this flowchart |
| `Ctrl K` | Commands: run anything, or jump to a step |
| `Ctrl Z`, `Ctrl Shift Z` | Undo, redo |
| `Ctrl C`, `Ctrl X`, `Ctrl V` | Copy, cut, paste. This works between flowcharts too |
| `Ctrl D` | Duplicate |
| `Ctrl G`, `Ctrl Shift G` | Group, ungroup |
| `Ctrl A` | Select everything |
| `Delete` | Delete what is selected |
| Arrow keys | Move what is selected. With Shift, move it further |
| `Enter` | Rename the selected step |
| `Shift 1`, `Shift 0` | Fit to the screen, zoom to 100% |
| `Space` and drag | Move the canvas |
| `Esc` | Close, or select nothing |

## Questions

What people ask first.

| Question | Answer |
| --- | --- |
| Where are my flowcharts kept? | In Sundial, on this computer. They are in your backups, and in Sync between devices if you use it. |
| Can two people work on one at the same time? | No. Send the flowchart file, and use Versions to see what changed. |
| I deleted a flowchart by mistake. | Press Ctrl/⌘ Z, or restore a backup in Settings. |
| An arrow takes a strange way round. | Press **Tidy up**, or move one of its steps. You can also choose another route for it. |
| The words on a step are cut off. | Pull the step wider. The whole text is in the pane, and in Present. |
| I cannot see any steps. | Press Shift 1 to fit everything on the screen. |
