import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { points } from '../src/core/book.ts';
import { sheets } from '../src/core/excel.ts';
import { preset } from '../src/core/presets.ts';
import { career, record } from '../src/core/record.ts';
import { assemble, inPeriod, runStorms } from '../src/core/run.ts';
import { workbook } from '../src/core/xlsx.ts';

const office = ['/usr/bin/soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice'].find((p) => existsSync(p));
const c = { ...preset('gulf-warehouses'), from: 1980 }, idx = inPeriod(1980), x = assemble(1980, 48, [{ idx, out: runStorms(points(c), idx, 48) }]), r = record(x, c.attach, c.limit);
const cells = (l: string) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? []).map((q) => q.replace(/,$/, '').replace(/^"|"$/g, ''));

describe('workbook', () => {
  it('carries formulas, not pasted results', () => {
    const s = Buffer.from(workbook(sheets(c, x, r))).toString('utf8');
    for (const f of ['SUMPRODUCT(', 'SUMIF(', 'AVERAGE(', 'COUNTIF(']) expect(s).toContain(f);
    expect((s.match(/<f>/g) ?? []).length).toBeGreaterThan(200); expect(s).not.toMatch(/NaN|Infinity|undefined/);
  });
  for (const layer of [[c.attach, c.limit], [20, 90]] as const) it.skipIf(!office)(`recalculates to the app's own numbers at ${layer[1]} excess ${layer[0]}`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'near-')), q = record(x, layer[0], layer[1]);
    // the second layer is typed into the first layer's workbook, as a person would, by changing its two input cells
    const sh = sheets(c, x, r); (sh[0].rows[5][1] as { v: number }).v = layer[0]; (sh[0].rows[6][1] as { v: number }).v = layer[1];
    writeFileSync(join(dir, 'c.xlsx'), workbook(sh, false)); // no cached values, so every result below was computed by LibreOffice
    execFileSync(office!, [`-env:UserInstallation=file://${dir}/p`, '--headless', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,false,false,false,false,-1', '--outdir', dir, join(dir, 'c.xlsx')], { stdio: 'pipe', timeout: 110000 });
    const read = (n: string) => readFileSync(join(dir, `c-${n}.csv`), 'utf8').split('\n').map(cells), sum = read('Summary');
    const near = (a: string, b: number) => expect(Math.abs((a.endsWith('%') ? Number(a.slice(0, -1)) / 100 : Number(a)) - b)).toBeLessThan(1e-4 * Math.max(1e-3, Math.abs(b)) + 1e-9);
    near(sum[12][1], q.paid); near(sum[13][1], q.rewound); near(sum[14][1], q.hit); near(sum[15][1], career(q, 12).rewound); expect(Number(sum[16][1])).toBe(q.byYear.filter((y) => y.paid > 0).length);
    read('Years').slice(4, 4 + q.years).forEach((row, i) => { near(row[1], q.byYear[i].paid); near(row[2], q.byYear[i].rewound); near(row[3], q.byYear[i].quiet); });
    rmSync(dir, { recursive: true });
  }, 120000);
});
