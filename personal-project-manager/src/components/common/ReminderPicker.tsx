import { Bell, BellOff } from 'lucide-react';
import { format } from 'date-fns';
import { ensureNotifications, reminderPresets } from '@/lib/reminders';
import { cn } from '@/lib/utils';

/**
 * "Remind me": one click for the usual times (in an hour, tomorrow morning, the day before or on
 * the due date), or any date and time. The first reminder asks the browser to allow notifications.
 */
export function ReminderPicker({ value, onChange, due, className }: { value: string | null | undefined; onChange: (v: string | null) => void; due?: string | null; className?: string }) {
  const set = (v: string | null) => {
    onChange(v);
    if (v) void ensureNotifications();
  };
  const presets = reminderPresets(due);
  const past = !!value && value < format(new Date(), "yyyy-MM-dd'T'HH:mm");
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center gap-1.5">
        <input
          type="datetime-local"
          value={value ?? ''}
          onChange={(e) => set(e.target.value || null)}
          className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-xs"
          aria-label="Reminder date and time"
        />
        {value && (
          <button type="button" onClick={() => onChange(null)} className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label="Remove reminder" title="Remove reminder">
            <BellOff className="size-3.5" />
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => set(p.at)}
            className={cn('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[0.68rem] text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer', value === p.at && 'border-primary bg-primary/10 text-primary')}
          >
            <Bell className="size-3" /> {p.label}
          </button>
        ))}
      </div>
      {past && <p className="text-[0.66rem] text-muted-foreground">This time has passed. Pick a new one to be reminded again.</p>}
    </div>
  );
}
