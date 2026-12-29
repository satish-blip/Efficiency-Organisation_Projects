import { describe, expect, it } from 'vitest';
import { answersTemplate, importAnswersCsv, importSheet, parseCsv, parseLosses, readCase, readWorkspace, sheetPayload, toCsv, ImportError } from '../src/core/io.ts';
import { defaultWorkspace, gulf, casualty, blankCase } from '../src/core/presets.ts';
import { num, money, pct, withUnit } from '../src/core/format.ts';
import { auditMarkdown, briefMarkdown, findings, headline } from '../src/core/brief.ts';
import { analyse } from '../src/core/analyse.ts';
import { runChecks } from '../src/core/checks.ts';

describe('import', () => {
  it('round-trips the default workspace unchanged', () => {
    const w = defaultWorkspace();
    expect(readWorkspace(JSON.parse(JSON.stringify(w)))).toEqual(w);
  });
  it('rebuilds hostile files instead of trusting them', () => {
    const c = readCase(JSON.parse('{"title":"<img src=x onerror=alert(1)>","experts":[{"id":"__proto__","name":"x"},{"id":"a","name":"A"},{"id":"a","name":"dup"}],"questions":[{"id":"q","text":"t","kind":"target","role":"q90"},{"id":"q2","text":"t","kind":"target","role":"q90"}],"answers":{"a":{"q":{"r1":[3,2,1]}},"__proto__":{"polluted":1}},"tail":{"threshold":"5","years":-4,"losses":[1,"2",null,-3,1e999]},"rule":{"kind":"evil","own":{"a":-5}}}'));
    expect(c.experts).toHaveLength(1);
    expect(c.questions).toHaveLength(1);
    expect(c.answers.a).toEqual({});
    expect(c.tail.losses).toEqual([1]);
    expect(c.tail.years).toBe(0.1);
    expect(c.rule).toEqual({ kind: 'equal', own: {}, reason: '' });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('refuses files that are not ours', () => {
    expect(() => readWorkspace({ hello: 1 })).toThrow(ImportError);
    expect(() => readCase([])).toThrow(ImportError);
    expect(() => importSheet(gulf, { format: 'plumbline-answers', caseId: 'other', name: 'x', answers: {} })).toThrow(/different case/);
  });
  it('keeps the attachment at or above the threshold', () => expect(readCase({ tail: { threshold: 10, attach: 2 } }).tail.attach).toBe(10));
});

describe('losses', () => {
  it('reads the formats people paste', () => {
    expect(parseLosses('5.4, 7,250,000\n$12.5m 800k; 1.2bn "9"').losses).toEqual([5.4, 7.25, 12.5, 0.8, 1200, 9]);
    expect(parseLosses('loss\n6\nn/a')).toEqual({ losses: [6], skipped: ['loss', 'n/a'] });
  });
});

describe('csv', () => {
  it('handles quotes, commas and line breaks', () => expect(parseCsv('a,"b ""q"", c"\r\n"x\ny",2\n')).toEqual([['a', 'b "q", c'], ['x\ny', '2']]));
  it('defuses spreadsheet formulas', () => expect(toCsv([['=HYPERLINK("x")', -5]])).toBe('"\'=HYPERLINK(""x"")","-5"\r\n'));
  it('round-trips a template', () => {
    const r = importAnswersCsv({ ...gulf, answers: {} }, answersTemplate(gulf));
    expect(r.rejected).toEqual([]); expect(r.added).toEqual([]); expect(r.accepted).toBe(6 * 15);
    expect(r.case.answers.e1.q99.r2).toEqual(gulf.answers.e1.q99.r2);
  });
  it('explains each bad row and adds new people', () => {
    const r = importAnswersCsv(gulf, 'panellist,question_id,low_5,middle_50,high_95\nNew One,q90,10,20,30\nNew One,zzz,1,2,3\nNew One,q99,30,20,10\n');
    expect(r.accepted).toBe(1); expect(r.added).toEqual(['New One']); expect(r.rejected).toHaveLength(2); expect(r.rejected[1]).toMatch(/Row 4/);
    expect(gulf.experts).toHaveLength(6);
  });
});

describe('answer sheets', () => {
  it('never carry known answers, sources or other people’s views', () => {
    const s = JSON.stringify(sheetPayload(gulf, 1));
    expect(s).not.toMatch(/truth|source|88\.5|18804|Varga|Okafor/);
  });
  it('round two asks target questions only', () => expect(sheetPayload(gulf, 2).questions).toHaveLength(3));
});

describe('words and numbers', () => {
  it('formats without false precision', () => {
    expect(num(31574.4)).toBe('31,600'); expect(num(1.5e-11)).toBe('1.5×10⁻¹¹'); expect(num(0)).toBe('0'); expect(num(NaN)).toBe('–');
    expect(money(2.6227)).toBe('$2.62m'); expect(money(0.42)).toBe('$420k'); expect(money(1500)).toBe('$1.5bn');
    expect(pct(0.001)).toBe('<1%'); expect(withUnit(185, '$000')).toBe('$185,000'); expect(withUnit(28, '$bn')).toBe('$28bn');
  });
  it('writes a complete brief and audit trail for each case', () => {
    for (const c of [gulf, casualty, blankCase('b')]) {
      const a = analyse(c);
      const text = briefMarkdown(c, a) + auditMarkdown(c, a, runChecks(c, a), new Date('2026-12-29'));
      expect(text).not.toMatch(/NaN|undefined|Infinity|\[object/);
      expect(headline(c, a).lead.length).toBeGreaterThan(5);
    }
  });
  it('hides names everywhere when asked', () => {
    const c = { ...gulf, hideNames: true, log: [{ at: '2026-01-01T00:00:00Z', what: 'Own weights set: R. Okafor 2', why: 'S. Lindqvist asked' }], decision: { value: 2, reason: 'M. Varga agreed', by: '', at: '' } };
    const a = analyse(c);
    const t = briefMarkdown(c, a) + auditMarkdown(c, a, runChecks(c, a)) + JSON.stringify(findings(c, a));
    expect(t).not.toMatch(/Varga|Okafor|Lindqvist|Alvarez|Whitlock|Moreau/);
  });
});
