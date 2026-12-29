import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/input';
import { uiStore, useUI } from '@/store/ui';
import { orderedNav, useNavItems, EXTRA_ITEMS } from '@/components/layout/nav';
import { modKey } from '@/lib/utils';

const GENERAL: [string, string[]][] = [
  ['Command palette & search', [modKey, 'K']],
  ['Undo last change', [modKey, 'Z']],
  ['Redo', [modKey, 'Y']],
  ['Copy selected / hovered task or project', [modKey, 'C']],
  ['Paste copied task or project', [modKey, 'V']],
  ['Save snapshot now', [modKey, 'S']],
  ['Search', ['/']],
  ['Quick add task', ['N']],
  ['Keyboard shortcuts', ['?']],
  ['Show shortcuts on everything in sight', [modKey]],
  ['Toggle sidebar', ['[']],
  ['Toggle dark mode', ['Shift', 'D']],
  ['Minimalistic Mode', ['Alt', 'M']],
  ['Full screen', ['Alt', 'F']],
  ['Save in a dialog', [modKey, 'Enter']],
];

export function ShortcutsDialog() {
  const NAV_ITEMS = orderedNav(useNavItems());
  const open = useUI((s) => s.shortcutsOpen);
  return (
    <Dialog open={open} onOpenChange={(o) => uiStore.set({ shortcutsOpen: o })}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Shortcuts work anywhere except while typing in a field.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 px-5 pb-5 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-wider text-muted-foreground">General</p>
            {GENERAL.map(([label, keys]) => (
              <div key={label} className="flex items-center justify-between py-1.5 text-[0.8rem]">
                <span>{label}</span>
                <span className="flex gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
              </div>
            ))}
          </div>
          <div>
            <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-wider text-muted-foreground">Navigate (press G, then…)</p>
            {[...NAV_ITEMS, ...EXTRA_ITEMS].map((n) => (
              <div key={n.name} className="flex items-center justify-between py-1.5 text-[0.8rem]">
                <span>{n.label}</span>
                <span className="flex gap-1">{n.shortcut.split(' ').map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
