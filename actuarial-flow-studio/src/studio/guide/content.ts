/**
 * How to use flowcharts. This text is the whole guide: the app shows it (Guide.tsx), and `npm run docs`
 * writes the same into the Markdown guides of Flow Studio and Sundial. **Bold** is a name on the screen,
 * `code` is something to type.
 */
import { VAR_TYPE_META } from '../looks';
import { NODE_TYPES, VAR_TYPES, type NodeType, type VarType } from '../types';
import { lesson, type Chapter, type Film } from './example';

export type PictureName = 'map' | 'anatomy' | 'looks' | 'arrows' | 'routes' | 'groups' | 'variables' | 'apps';
export type Block =
  | { is: 'text'; text: string }
  | { is: 'title'; text: string }
  | { is: 'list'; items: string[]; numbered?: boolean }
  | { is: 'table'; head: string[]; rows: string[][] }
  | { is: 'picture'; name: PictureName }
  | { is: 'film'; key: string; film: Film }
  | { is: 'types'; rows: { type: NodeType; use: string; tip: string }[] }
  | { is: 'walk'; chapters: Chapter[] };
export interface Section {
  id: string;
  title: string;
  /** One sentence on what it is for. */
  intro: string;
  blocks: Block[];
}

const USE: Record<NodeType, [use: string, tip: string]> = {
  process: ['Work that a person or a system does.', 'Start its name with a verb: Agree the price, Load the file.'],
  screen: ['A page or view that people see.', 'List what is on it. An arrow between two screens becomes Screen navigation.'],
  calculation: ['A formula, a model or a rating step.', 'Type the formula. The variables in it are linked on their own.'],
  decision: ['A question that splits the flow.', 'Give it one output for each answer, and label the arrows Yes and No.'],
  data: ['Where information comes from or is kept: a file, table or database.', 'Set what it makes, so that every formula can be traced back to it.'],
  output: ['What comes out: a report, a letter, a number for the board.', 'Set what it uses. Tracing then shows what is behind it.'],
  note: ['A remark on the canvas, for whoever reads the flowchart.', 'It has no dots, because it is not part of the flow.'],
  subflow: ['A step that has a flowchart of its own.', 'Keep the big picture on one page, and name the other flowchart in the summary.'],
};
const VALUE: Record<VarType, [example: string, about: string]> = {
  number: ['1.35', 'Any number. 1,000,000 with commas is fine.'],
  percent: ['60%', '60 and 60% mean the same.'],
  currency: ['620,000', 'Put the sign in **Unit**, such as $ or £.'],
  table: ['Factors by age', 'The name of a table. It cannot be used in a formula.'],
  boolean: ['yes', 'Yes counts as 1 in a formula, and no as 0.'],
  text: ['Motor', 'Words. They cannot be used in a formula.'],
  formula: ['= a / b', 'Worked out from other variables. Any numeric type can have a formula too.'],
};

export function guide({ sundial }: { sundial: boolean }): Section[] {
  const { chapters, films } = lesson();
  const film = (key: string): Block => ({ is: 'film', key, film: chapters.find((c) => c.id === key)?.film ?? films[key as keyof typeof films] });
  const text = (t: string): Block => ({ is: 'text', text: t });
  const title = (t: string): Block => ({ is: 'title', text: t });
  const list = (...items: string[]): Block => ({ is: 'list', items });
  const steps = (...items: string[]): Block => ({ is: 'list', items, numbered: true });
  const picture = (name: PictureName): Block => ({ is: 'picture', name });
  const table = (head: string[], ...rows: string[][]): Block => ({ is: 'table', head, rows });

  return [
    {
      id: 'start', title: 'Start here', intro: 'A flowchart is made of steps, and arrows between them. Everything else is there to help you with those two.',
      blocks: [
        steps(
          sundial ? 'Open **Flowcharts** in Sundial’s menu, or press G and then X.' : 'Open Flow Studio. You see the list of your flowcharts.',
          'Press **New** for an empty canvas, or choose one of the examples under it.',
          'Double-click the canvas, type a name and press Enter. That is your first step.',
          'Press on the dot at its right, pull into empty space and let go. That is the second one, already joined.',
        ),
        film('quick'),
        text(sundial ? 'There is no Save button. Every change is saved in Sundial as you make it, and is part of your backups.' : 'There is no Save button. Every change is saved in this browser as you make it. Clearing the browser’s data also clears your flowcharts, so export the ones that matter.'),
        title('The parts of the screen'),
        picture('map'),
        {
          is: 'list', numbered: true,
          items: [
            'The **name** of the flowchart. Click it to change it.',
            'The **kinds of step**. Click one to add it, or drag it onto the canvas.',
            'The **canvas**. Drag it to look around.',
            'The **details** of whatever you clicked. The button at the right end of the top bar hides or shows this pane.',
            'The **map**. Drag in it to move. The buttons under it zoom and fit everything on the screen.',
            'The **panel** at the bottom, for **Variables**, **Checks** and **Versions**.',
            '**Find** looks for words in this flowchart.',
            '**Present** shows it without the tools.',
            '**Export** makes a file or a picture.',
            'Undo, redo, two ways to use the mouse, **Tidy up** and **View**.',
          ],
        },
      ],
    },
    {
      id: 'together', title: 'Build one together', intro: 'A small flowchart that uses every kind of step and every part of the editor: is this renewal priced high enough? Watch each part, then do it yourself.',
      blocks: [{ is: 'walk', chapters }],
    },
    {
      id: 'types', title: 'The eight kinds of step', intro: 'The kind sets the icon and the colour, and tells the reader what to expect. You can change it later under Type.',
      blocks: [{ is: 'types', rows: NODE_TYPES.map((type) => ({ type, use: USE[type][0], tip: USE[type][1] })) }],
    },
    {
      id: 'step', title: 'What a step can hold', intro: 'Click a step to see all of it in the pane at the right. Only the name is needed.',
      blocks: [
        picture('anatomy'),
        table(['In the pane', 'What it is for', 'On the canvas?'],
          ['**Name**', 'What the step is called.', 'Yes'],
          ['**Summary**', 'A line or two of explanation.', 'Yes'],
          ['**Type** and **Status**', 'The kind of step, and how far it is.', 'Yes'],
          ['**People** and **Team**', 'Who does it.', 'Yes'],
          ['**Formula and variables**', 'What it works out, uses and makes.', 'Yes'],
          ['**List**', 'Parts, fields or things to do. Paste several lines to add them all.', 'The first six'],
          ['**Colours and border**', 'A palette or your own colours, the border and the corners.', 'Yes'],
          ['**Ports**', 'The dots that arrows start from and lead to.', 'Yes'],
          ['**Notes**', 'Background that would be too much on the canvas.', 'No'],
          ['**Instructions for an AI agent**', 'How the step should be built. It goes into the AI agent export.', 'No'],
          ['**Comments**', 'Questions and answers.', 'How many are open']),
        picture('looks'),
        list(
          'For your own colours, open **Custom colours** and pick them or type a code such as `#0f766e`. **Back to the standard look** clears them.',
          'A step grows to fit its text. Pull its edges to make it wider.',
          'Select several steps to change their status, people or colours together.',
        ),
      ],
    },
    {
      id: 'people', title: 'Put people on steps', intro: sundial ? 'The people of your Team are ready to choose.' : 'Type the names of whoever does the work.',
      blocks: [
        ...(sundial
          ? [steps('Click a step. Under **People**, start typing a name. Your Team comes first, and so does your own name.', 'Press Enter to put them on it. A step can have several people.', 'Somebody who is not in your Team? Type the full name and choose **Add a new name**. They are kept in this flowchart only.')]
          : [steps('Click a step. Under **People**, type a name and press Enter.', 'The next time, the name is offered to you. A step can have several people.')]),
        list(
          'Select several steps, or click a group, to put somebody on all of them at once.',
          'To see the steps of one person, press **View**, then **Legend and people**, and click their name.',
          ...(sundial
            ? ['If you change a name on the Team page, it changes in your flowcharts too.', 'When you import a file, its people are matched to your Team by name. The others stay on their steps, and Sundial tells you who they are.', 'Putting somebody on a step does not make a task in Sundial.']
            : ['In Sundial the names come from your Team there. A file from here is matched to it by name.']),
        ),
      ],
    },
    {
      id: 'arrows', title: 'Arrows and dots', intro: 'An arrow goes from a dot at the right of one step to a dot at the left of another.',
      blocks: [
        list(
          'Pull from a dot to a step to join them. Pull into empty space to add the next step.',
          'A dot can have many arrows. Several arrows between the same two steps run side by side.',
          'Add and name dots under **Ports**. A decision needs one output for each answer. Each dot can sit on any side.',
          'Double-click an arrow to type its label. Click it for everything else.',
        ),
        title('Kinds'),
        picture('arrows'),
        text('The kind is chosen for you from the steps at both ends, and you can change it. In **View**, **Legend and people**, you can hide a kind to see the rest more clearly.'),
        title('Routes'),
        picture('routes'),
        list('The line can be solid, dashed or dotted, thicker or thinner, in any colour, with a head at one end, both or none.', '**Turn around** swaps the direction. **Show movement along the arrow** makes it run.'),
      ],
    },
    {
      id: 'groups', title: 'Groups, frames and swimlanes', intro: 'Put a box around steps that belong together. The three kinds look different and work the same.',
      blocks: [
        picture('groups'),
        list(
          'Select steps and press Ctrl/⌘ G. Ctrl/⌘ Shift G takes the group away and leaves its steps.',
          'Drag a step into a group or out of it. A group can sit inside another group.',
          'Moving a group moves everything in it. Deleting a group deletes the steps in it too.',
          '**Fit to steps** wraps the group tightly around its steps.',
        ),
        title('Fold a group'),
        film('fold'),
      ],
    },
    {
      id: 'variables', title: 'Variables and formulas', intro: 'A variable is a number or an assumption that several steps share. You change it in one place, and see everything that it reaches.',
      blocks: [
        picture('variables'),
        title('What a variable has'),
        table(['Column', 'What to put in it'],
          ['**Key**', 'A short name for formulas: letters, numbers and _, such as `loss_ratio`. If you rename it, every formula follows.'],
          ['**Label**', 'The name in plain words.'],
          ['**Group**', 'Your own heading, such as Data or Assumptions.'],
          ['**Type**, **Value**, **Unit**', 'What sort of value it is, the value, and $ or years.'],
          ['**Formula**', 'In place of a value, such as `= claims_paid / premium`.'],
          ['**Result**', 'Filled in for you. If it cannot be worked out, it says why.'],
          ['**Made by**, **Used by**', 'The step it comes from, and how many steps use it.']),
        title('Types'),
        table(['Type', 'Example', 'Good to know'], ...VAR_TYPES.map((t) => [`**${VAR_TYPE_META[t]}**`, `\`${VALUE[t][0]}\``, VALUE[t][1]])),
        title('What you can write in a formula'),
        table(['Write', 'For', 'Example'],
          ['`+ - * / ^`', 'Add, take away, multiply, divide, to the power of', '`= premium * (1 + trend) ^ 2`'],
          ['`%`', 'A percentage', '`= premium * 5%`'],
          ['`= <> < > <= >=`', 'Compare. The answer is 1 or 0', '`= loss_ratio > target_ratio`'],
          ['`if(a, b, c)`', 'b when a is true, otherwise c', '`= if(age > 65, 1.2, 1)`'],
          ['`and` `or` `not`', 'Join conditions', '`= if(and(age > 65, claims > 0), 1.3, 1)`'],
          ['`min` `max` `sum` `avg`', 'Of any number of values', '`= max(0, loss_ratio - target_ratio)`'],
          ['`round(a, 2)`', 'To 2 decimals. Without the 2, to a whole number', '`= round(rate_change, 2)`'],
          ['`abs` `sqrt` `pow` `exp` `ln` `log`', 'Size without the sign, square root, power, e to the power, natural log, log to base 10', '`= pow(1 + trend, years)`']),
        title('Link variables to steps'),
        list(
          '**Makes**: choose the variables that come out of the step.',
          '**Uses**: a key in the step’s formula is found on its own, and marked “auto”. So is a key with a _ in the summary or notes, and any key in double braces, such as `{{premium}}`.',
          'You can also choose a variable under **Uses** yourself.',
        ),
        title('Draw the arrows for me'),
        film('wire'),
        text('Press **Auto-wire** again after a change: it adds what is new and takes away what no longer holds. It never touches the arrows that you drew.'),
        title('See what depends on what'),
        film('trace'),
        list('**Trace** works for a variable and for a step. The button is in the Variables table and at the top of the pane.', '**Dependencies** lists what goes into each variable, and everything a change to it reaches. **Tree** shows the same from the assumptions down.'),
        title('Try other numbers'),
        film('whatif'),
      ],
    },
    {
      id: 'tidy', title: 'Move around and tidy up', intro: 'Place steps by hand, or let the editor do it.',
      blocks: [
        film('tidy'),
        list(
          'Scroll to zoom, and drag the canvas to move. On a trackpad, pinch to zoom. On a phone, use two fingers.',
          'Steps snap to the grid, and pink lines show when they line up with others. Hold Alt to place a step freely.',
          'Hold Shift and drag to select with a box, or choose the box tool in the top bar.',
          'With several steps selected, the pane has buttons to line them up and to space them out.',
          '**View** has the grid, snapping, the map and the legend.',
        ),
      ],
    },
    {
      id: 'find', title: 'Find something', intro: 'For a long flowchart: press Ctrl/⌘ F or the Find button, and type.',
      blocks: [
        list(
          'Everything that matches stands out, and the view moves to the first one. Enter goes to the next, Shift Enter to the one before.',
          'It looks in names, summaries, lists, formulas, variables, people, teams, statuses, ports, notes, AI instructions, comments, groups and arrow labels. It says where the words are when you cannot see them on the step.',
          '**Search options** keep it to names only, one type, one status or one person. You can use them without typing anything: all steps that are Blocked, for example.',
          'If a step is inside a folded group, you are taken to the group.',
        ),
        text('Ctrl/⌘ K opens the list of commands. It also jumps to a step or variable by name, and can run anything in the editor: add a step, tidy up, export.'),
      ],
    },
    {
      id: 'checks', title: 'Checks', intro: 'The editor reads along while you work. The number on the Checks button is how many things to look at.',
      blocks: [
        table(['It says', 'What to do'],
          ['A name that is not a variable', 'Correct the spelling, or add the variable.'],
          ['Variables depend on each other', 'Two formulas need each other’s result. Change one of them.'],
          ['A formula cannot be read', 'It says what is missing, such as a bracket.'],
          ['Loop', 'Steps lead back to themselves. If that is meant, send it back from a decision, or make the arrow a Reference.'],
          ['Not connected to anything', 'Join the step, or make it a Note.'],
          ['A decision goes back; a variable is not used', 'Only good to know. These are not counted.']),
        text('Click a line to go to the step or variable.'),
      ],
    },
    {
      id: 'versions', title: 'Versions and undo', intro: 'Undo is for the last few minutes. A version is for “as it was before the meeting”.',
      blocks: [
        film('versions'),
        list(
          'Compare shows what was added in green, changed in amber and removed in red. Moving a step does not count as a change.',
          'Undo goes back 200 changes. It starts afresh when you open the flowchart again. Versions stay, and travel in the flowchart file.',
          ...(sundial ? ['With a flowchart open, Ctrl/⌘ Z undoes your changes in the flowchart. Your tasks and projects are left alone.'] : []),
        ),
      ],
    },
    {
      id: 'present', title: 'Present and comment', intro: 'Show the flowchart to others without the tools, and collect what they say.',
      blocks: [film('present'), list('Nothing can be moved by accident while you present.', 'Comments are kept in the flowchart. Tick one when it is settled: the count on the step then goes down.')],
    },
    {
      id: 'files', title: 'Files: export and import', intro: 'One file opens in both apps. The other formats are for people who have neither.',
      blocks: [
        picture('apps'),
        table(['Export', 'What you get', 'Use it for'],
          ['**Flowchart file (JSON)**', 'Everything, with versions and comments', 'Sending it to somebody, moving it between the apps, a backup'],
          ['**For an AI coding agent (Markdown)**', 'The steps in order, with formulas, variables and your instructions', 'Giving it to Claude Code or another agent to build'],
          ['**Excel**', 'The flowchart as shapes that you can edit, and lists of steps and variables', 'Working on it in a spreadsheet'],
          ['**Picture (PNG)**', 'A high-resolution picture', 'Slides, email, chat'],
          ['**Drawing (SVG)**', 'A drawing that stays sharp at any size', 'Documents and print'],
          ['**Mermaid diagram**', 'The flowchart as text', 'GitHub, Notion and wikis'],
          ['**Variables (CSV)**', 'The list of variables with what depends on them', 'A spreadsheet or a review of assumptions']),
        list(
          'To import, press **Import** in the list of flowcharts, or drop files anywhere on that page. Only flowchart files can be imported.',
          'If you already have the same flowchart, the file becomes a second copy. Nothing is written over.',
          'Files from the earlier Actuarial Flow Studio open too.',
          sundial ? 'To bring your flowcharts over from Flow Studio: there, open the **⋯** menu on a flowchart and choose **Export file**. Then import that file here.' : 'To use a flowchart in Sundial: open the **⋯** menu on it, choose **Export file**, and import that file on Sundial’s Flowcharts page.',
        ),
      ],
    },
    {
      id: 'keys', title: 'Keyboard shortcuts', intro: 'On a Mac, use ⌘ where it says Ctrl.',
      blocks: [
        table(['Keys', 'What they do'],
          ...(sundial ? [['`G` then `X`', 'Open Flowcharts from anywhere in Sundial']] : []),
          ['`Ctrl F`', 'Find in this flowchart'], ['`Ctrl K`', 'Commands: run anything, or jump to a step'], ['`Ctrl Z`, `Ctrl Shift Z`', 'Undo, redo'], ['`Ctrl C`, `Ctrl X`, `Ctrl V`', 'Copy, cut, paste. This works between flowcharts too'], ['`Ctrl D`', 'Duplicate'],
          ['`Ctrl G`, `Ctrl Shift G`', 'Group, ungroup'], ['`Ctrl A`', 'Select everything'], ['`Delete`', 'Delete what is selected'], ['Arrow keys', 'Move what is selected. With Shift, move it further'], ['`Enter`', 'Rename the selected step'],
          ['`Shift 1`, `Shift 0`', 'Fit to the screen, zoom to 100%'], ['`Space` and drag', 'Move the canvas'], ['`Esc`', 'Close, or select nothing']),
      ],
    },
    {
      id: 'questions', title: 'Questions', intro: 'What people ask first.',
      blocks: [
        table(['Question', 'Answer'],
          ['Where are my flowcharts kept?', sundial ? 'In Sundial, on this computer. They are in your backups, and in Sync between devices if you use it.' : 'In this browser, on this computer. Nothing is sent anywhere. Export a flowchart file to have a copy elsewhere.'],
          ['Can two people work on one at the same time?', 'No. Send the flowchart file, and use Versions to see what changed.'],
          ['I deleted a flowchart by mistake.', sundial ? 'Press Ctrl/⌘ Z, or restore a backup in Settings.' : 'Press **Undo** in the message at the bottom. It is there for eight seconds.'],
          ['An arrow takes a strange way round.', 'Press **Tidy up**, or move one of its steps. You can also choose another route for it.'],
          ['The words on a step are cut off.', 'Pull the step wider. The whole text is in the pane, and in Present.'],
          ['I cannot see any steps.', 'Press Shift 1 to fit everything on the screen.']),
      ],
    },
  ];
}

