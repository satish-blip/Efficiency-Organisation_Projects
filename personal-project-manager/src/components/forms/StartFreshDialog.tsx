import { useEffect, useState } from 'react';
import { Award, Brain, Briefcase, Check, Code2, FlaskConical, Sparkles, Target } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { uiStore, useUI } from '@/store/ui';
import { getSettings, updateSettings } from '@/store/settings';
import { db } from '@/db/database';
import { startFresh, writeSnapshot } from '@/db/backup';
import { newGoal, newProject } from '@/db/repository';
import { instantiateTemplate, PROJECT_TEMPLATES } from '@/lib/templates';
import { PROJECT_COLORS } from '@/lib/constants';
import { cn, pluralize } from '@/lib/utils';
import { navigate } from '@/hooks/useRoute';
import { toast } from '@/store/toast';
import type { Project, Task } from '@/types/models';

const ICONS = { brain: Brain, award: Award, code: Code2, flask: FlaskConical, briefcase: Briefcase, target: Target };

/**
 * Start fresh: removes every project, task, goal, note and time entry (a restore point is kept
 * in Settings → Data & backups), then optionally sets up the user's own goal and projects.
 */
export function StartFreshDialog() {
  const open = useUI((s) => s.startFreshOpen);
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [projects, setProjects] = useState('');
  const [templates, setTemplates] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      const current = getSettings().ownerName;
      setName(current === 'Me' ? '' : current);
      setGoal('');
      setProjects('');
      setTemplates([]);
    }
  }, [open]);

  const close = () => uiStore.set({ startFreshOpen: false });
  const projectNames = projects.split('\n').map((l) => l.trim()).filter(Boolean);

  const run = async () => {
    setBusy(true);
    try {
      const owner = name.trim() || 'Me';
      updateSettings({ ownerName: owner, seeded: true, sampleData: false });
      await startFresh();

      const created: Project[] = [];
      const tasks: Task[] = [];
      projectNames.forEach((n, i) => created.push(newProject({ name: n, owner, status: 'active', color: PROJECT_COLORS[i % PROJECT_COLORS.length] })));
      templates.forEach((id, i) => {
        const tpl = PROJECT_TEMPLATES.find((t) => t.id === id);
        if (!tpl) return;
        const r = instantiateTemplate(tpl, { owner, color: PROJECT_COLORS[(projectNames.length + i) % PROJECT_COLORS.length] }, new Date());
        created.push(r.project);
        tasks.push(...r.tasks.map((t) => ({ ...t, owner })));
      });
      const goals = goal.trim() ? [newGoal({ title: goal.trim(), projectIds: created.map((p) => p.id) })] : [];
      await db.transaction('rw', db.projects, db.tasks, db.goals, async () => {
        await db.projects.bulkPut(created);
        await db.tasks.bulkPut(tasks);
        await db.goals.bulkPut(goals);
      });
      await writeSnapshot();

      close();
      navigate(created.length ? 'projects' : 'dashboard');
      toast('Fresh start', {
        tone: 'success',
        description: created.length ? `Created ${pluralize(created.length, 'project')}${goals.length ? ' and your goal' : ''}.` : 'Sample data removed. A restore point is in Settings.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-2xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" /> Start fresh with my own work
          </DialogTitle>
          <DialogDescription>
            Removes all projects, tasks, goals, notes and time entries, including the sample data. A restore point is kept in Settings → Data & backups. Your preferences and saved logins stay.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 px-5 pb-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Your name">
              <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Satish" />
            </Field>
            <Field label="A long-term goal (optional)">
              <Input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Become an AI + Actuarial Leader" />
            </Field>
          </div>
          <Field label="Projects to create (optional, one per line)" hint="They are linked to your goal. You can add details later.">
            <AutoTextarea minRows={3} maxHeight={260} value={projects} onChange={(e) => setProjects(e.target.value)} placeholder={'AI Diploma\nRAG Systems\nPricing engine rebuild'} />
          </Field>
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Or start projects from templates (optional)</p>
            <div className="grid gap-1.5 sm:grid-cols-3">
              {PROJECT_TEMPLATES.map((t) => {
                const Icon = ICONS[t.icon];
                const on = templates.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTemplates((x) => (on ? x.filter((y) => y !== t.id) : [...x, t.id]))}
                    className={cn('flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer', on ? 'border-primary/50 bg-primary/8 text-foreground' : 'hover:bg-accent')}
                    aria-pressed={on}
                  >
                    <Icon className="size-3.5 shrink-0 text-primary" />
                    <span className="flex-1 truncate">{t.name}</span>
                    {on && <Check className="size-3.5 text-primary" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => void run()}>
            {busy ? 'Clearing…' : projectNames.length + templates.length ? `Clear data and create ${pluralize(projectNames.length + templates.length, 'project')}` : 'Clear data and start fresh'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
