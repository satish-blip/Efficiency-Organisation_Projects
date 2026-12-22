import { describe, expect, it } from 'vitest';
import { sanitizeLocalFilename, toDownloadFilename } from '@/export/filename';

describe('Local export filename formatting', () => {
  it('preserves user capitalization, spaces, hyphens, and parentheses', () => {
    expect(toDownloadFilename('Motor Rating Q4 - UK (v2.1)', 'xlsx')).toBe('Motor Rating Q4 - UK (v2.1).xlsx');
    expect(toDownloadFilename('Personal Auto Rating', 'png')).toBe('Personal Auto Rating.png');
  });

  it('replaces only OS-illegal characters and strips duplicate extensions', () => {
    expect(toDownloadFilename('Reserving: Q4/2026 *Final*', 'xlsx')).toBe('Reserving- Q4-2026 -Final-.xlsx');
    expect(toDownloadFilename('My Model.xlsx', 'xlsx')).toBe('My Model.xlsx');
    expect(sanitizeLocalFilename('   ')).toBe('Actuarial Flowchart');
  });
});
