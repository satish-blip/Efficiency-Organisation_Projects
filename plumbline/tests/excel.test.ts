import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { caseWorkbook } from '../src/core/excel.ts';
import { analyse } from '../src/core/analyse.ts';
import { casualty, gulf, blankCase } from '../src/core/presets.ts';
import { parseCsv } from '../src/core/io.ts';
import type { Case } from '../src/core/model.ts';

const office = ['/usr/bin/soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice'].find((p) => existsSync(p));

/** Opens the workbook in LibreOffice, forces a recalculation, and reads every sheet back as CSV. */
function recalc(c: Case) {
  const a = analyse(c);
  const { bytes, cost } = caseWorkbook(c, a, false);
  const dir = mkdtempSync(join(tmpdir(), 'plumb-'));
  // no cached values are written, so any number read back was computed by LibreOffice from the formula
  writeFileSync(join(dir, 'case.xlsx'), bytes);
  execFileSync(office!, [`-env:UserInstallation=file://${dir}/profile`, '--headless', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,false,false,false,false,-1', '--outdir', dir, join(dir, 'case.xlsx')], { stdio: 'pipe', timeout: 120000 });
  const read = (n: string) => parseCsv(execFileSync('cat', [join(dir, `case-${n}.csv`)], { encoding: 'utf8', maxBuffer: 1e8 }));
  return { a, cost, read };
}

describe('workbook', () => {
  it('writes formulas, not pasted totals', () => {
    const s = Buffer.from(caseWorkbook(gulf, analyse(gulf)).bytes).toString('utf8');
    for (const fn of ['CHIDIST(', 'COUNTIFS(', 'SUMPRODUCT(', 'MATCH(', 'SMALL(', 'NORMSINV(']) expect(s).toContain(`${fn}`);
    expect((s.match(/<f>/g) ?? []).length).toBeGreaterThan(8000);
    expect(s).not.toMatch(/NaN|Infinity|undefined/);
  });
  it('survives an empty case', () => expect(caseWorkbook(blankCase('b'), analyse(blankCase('b'))).cost).toBeNull());

  const variants: [string, Case][] = [
    ['gulf, track record', gulf], ['casualty, question by question', { ...casualty, rule: { ...casualty.rule, kind: 'item' } }],
    ['gulf, own weights', { ...gulf, rule: { kind: 'own', own: { e1: 1, e3: 3 }, reason: 'test' } }], ['casualty, equal', { ...casualty, rule: { ...casualty.rule, kind: 'equal' } }],
  ];
  for (const [name, c] of variants)
    it.skipIf(!office)(`recalculates to the app’s own numbers: ${name}`, () => {
      const { a, cost, read } = recalc(c);
      const scores = read('Scores').slice(-c.experts.length);
      scores.forEach((r, i) => {
        const s = a.pool.scores[i];
        expect(Number(r[7])).toBeCloseTo(s.calibration, 6);
        expect(Number(r[8])).toBeCloseTo(s.information, 6);
      });
      const answers = read('Pool').filter((r) => r[0] === 'Answer');
      ['freq', 'q90', 'q99'].forEach((q, i) => a.pool.pooled[q].triple.forEach((v, j) => expect(Number(answers[i][j + 1]) / v).toBeCloseTo(1, 6)));
      const row = read('Tail').find((r) => r[0].startsWith('Expected annual loss'))!;
      expect(Number(row[1]) / cost!).toBeCloseTo(1, 6);
      expect(Math.abs(Number(row[1]) / a.tail!.blend.cost - 1)).toBeLessThan(0.01);
      for (const n of ['Seeds', 'Scores', 'Pool', 'Tail', 'Severity', 'Frequency']) expect(JSON.stringify(read(n))).not.toMatch(/#(N\/A|VALUE|REF|NAME|DIV|NUM)|Err:/);
    }, 180000);
});
