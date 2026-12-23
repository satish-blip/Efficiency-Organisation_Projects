import { useRef, useState } from 'react';
import { format } from 'date-fns';
import { CalendarPlus, Download, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox, Switch } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { NativeSelect } from '@/components/ui/input';
import { useExternalCalendars } from '@/hooks/useExternalCalendars';
import { useWorkspace } from '@/hooks/useData';
import { askDelete } from '@/lib/deleteActions';
import { importIcsFile, isIcsFile, removeCalendar, setCalendarVisible } from '@/lib/externalCalendars';
import { useDropTarget } from '@/lib/drag';
import { buildIcs } from '@/lib/ics';
import { collectIcsEvents, DEFAULT_ICS_EXPORT, type IcsExportOptions, type IcsRange } from '@/lib/icsExport';
import { getRoutineById } from '@/lib/routines';
import { cn, downloadFile, pluralize, toISODate } from '@/lib/utils';
import { activeRoutineOf, useSettings } from '@/store/settings';
import { toast } from '@/store/toast';
import { uiStore, useUI } from '@/store/ui';
import type { ExternalCalendar } from '@/types/external';

/** Import dropped or chosen .ics files and say what happened. Shared by Calendar, Today and the dialog. */
export async function importCalendars(files: File[]): Promise<void> {
  const calendars = files.filter(isIcsFile);
  if (!calendars.length) return void toast('Drop a calendar file (.ics)', { description: 'Google Calendar, Outlook and Apple Calendar can all export one.', tone: 'error' });
  for (const file of calendars) {
    try {
      const { calendar, replaced, warnings } = await importIcsFile(file);
      toast(replaced ? `Updated ${calendar.name}` : `Imported ${calendar.name}`, {
        description: [`${pluralize(calendar.eventCount, 'event')}, read-only.`, ...warnings].join(' '),
        tone: 'success',
        duration: warnings.length ? 12_000 : 5000,
      });
    } catch (e) {
      toast(`Could not import ${file.name}`, { description: e instanceof Error ? e.message : undefined, tone: 'error', duration: 8000 });
    }
  }
}

/** Import calendar files, show or hide them, and export Sundial's own dates. */
export function CalendarsDialog() {
  const open = useUI((s) => s.calendarsOpen);
  return (
    <Dialog open={open} onOpenChange={(o) => uiStore.set({ calendarsOpen: o })}>
      <DialogContent className="max-w-xl">{open && <Body />}</DialogContent>
    </Dialog>
  );
}

function Body() {
  const { calendars } = useExternalCalendars();
  const { tasks, projects, goals } = useWorkspace();
  const routinesOn = useSettings((s) => s.routines);
  const activeRoutine = useSettings(activeRoutineOf);
  const customRoutines = useSettings((s) => s.customRoutines);
  const routine = getRoutineById(activeRoutine?.routineId, customRoutines);
  const [options, setOptions] = useState<IcsExportOptions>(DEFAULT_ICS_EXPORT);
  const input = useRef<HTMLInputElement>(null);
  const drop = useDropTarget({ accept: [], files: importCalendars });

  const out = collectIcsEvents({ tasks, projects, goals, routine, routineConfig: activeRoutine }, options, new Date());

  const remove = (c: ExternalCalendar) =>
    askDelete({
      title: `Remove the calendar “${c.name}”?`,
      detail: `Its ${pluralize(c.eventCount, 'event')} will no longer show in Sundial. The calendar file itself is not touched.`,
      verb: 'Remove',
      run: () => removeCalendar(c.id),
      done: `Removed ${c.name}`,
    });

  const exportFile = () => {
    downloadFile(`sundial-${toISODate(new Date())}.ics`, buildIcs(out, { name: 'Sundial', now: new Date() }), 'text/calendar');
  };

  const row = (key: 'timeblocks' | 'deadlines' | 'taskDates' | 'routine', label: string, hint: string, disabled = false) => (
    <label className={cn('flex items-start gap-2.5 text-xs', disabled ? 'opacity-50' : 'cursor-pointer')}>
      <Checkbox className="mt-0.5" checked={options[key] && !disabled} disabled={disabled} onCheckedChange={(v) => setOptions({ ...options, [key]: v === true })} />
      <span className="min-w-0">
        <span className="font-medium">{label}</span>
        <span className="block text-muted-foreground">{hint}</span>
      </span>
    </label>
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>Calendar files</DialogTitle>
        <DialogDescription>Bring in your work calendar, or take your Sundial dates to another one. Files stay on this device.</DialogDescription>
      </DialogHeader>
      <div className="space-y-5 px-5 pb-5">
        <section className="space-y-2.5" aria-labelledby="ics-in">
          <h3 id="ics-in" className="text-xs font-semibold">
            Your calendars
          </h3>
          {calendars.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {calendars.map((c) => (
                <li key={c.id} className="flex items-center gap-2.5 px-3 py-2 text-xs">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {pluralize(c.eventCount, 'event')} · imported {format(new Date(c.importedAt), 'd MMM yyyy')}
                    </span>
                  </span>
                  <Switch checked={c.visible} onCheckedChange={(v) => void setCalendarVisible(c.id, v)} aria-label={`Show ${c.name}`} />
                  <Button variant="ghost" size="icon-sm" onClick={() => void remove(c)} aria-label={`Remove ${c.name}`} title="Remove">
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div {...drop.props} className={cn('flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3 text-xs', drop.over && 'border-primary bg-primary/5')}>
            <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
              <CalendarPlus /> Import a file
            </Button>
            <span className="min-w-0 flex-1 text-muted-foreground">or drop an .ics file here. Its events show on Calendar and Today, and never in Tasks. Import it again to refresh it.</span>
            <input
              ref={input}
              type="file"
              accept=".ics,.ical,text/calendar"
              multiple
              hidden
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (files.length) void importCalendars(files);
              }}
            />
          </div>
        </section>

        <section className="space-y-2.5 border-t pt-4" aria-labelledby="ics-out">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="ics-out" className="text-xs font-semibold">
              Export to another calendar
            </h3>
            <NativeSelect<IcsRange>
              value={options.range}
              onChange={(range) => setOptions({ ...options, range })}
              aria-label="Dates to export"
              className="w-36 text-xs"
              options={[
                { value: 'today', label: 'Today only' },
                { value: 'month', label: 'Next 4 weeks' },
                { value: 'all', label: 'Everything' },
              ]}
            />
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 [&>*]:min-w-0">
            {row('timeblocks', 'Time blocks', 'Tasks placed at a time on Today')}
            {row('deadlines', 'Milestones and deadlines', 'Also project and goal dates')}
            {row('taskDates', 'Task due dates', 'Every open task with a date')}
            {routinesOn && row('routine', 'Routine', routine ? `${routine.name}, up to 4 weeks` : 'No active routine', !routine)}
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs tabular-nums text-muted-foreground">{out.length ? pluralize(out.length, 'event') : 'Nothing to export with these choices'}</span>
            <Button size="sm" onClick={exportFile} disabled={!out.length}>
              <Download /> Export .ics
            </Button>
          </div>
        </section>
      </div>
    </>
  );
}
