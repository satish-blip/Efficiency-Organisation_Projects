/**
 * The practice bank. Two kinds of question:
 *   - tail intuition: the answer is computed here from first principles, so it cannot be out of date;
 *   - record: a published figure with its source. All were checked against the source in December 2026.
 */
import type { Scale } from './model.ts';

export interface BankItem {
  id: string;
  topic: 'Tail intuition' | 'Catastrophe record' | 'Casualty record';
  text: string;
  unit: string;
  scale: Scale;
  truth: number;
  /** How the answer is obtained: the working, or the publisher. */
  because: string;
  url?: string;
}

const NCEI = 'https://www.ncei.noaa.gov/access/billions/dcmi.pdf';
const math = (id: string, text: string, unit: string, truth: number, because: string, scale: Scale = 'log'): BankItem => ({
  id, topic: 'Tail intuition', text, unit, scale, truth, because,
});
const cat = (id: string, text: string, unit: string, truth: number, because: string, url: string): BankItem => ({
  id, topic: 'Catastrophe record', text, unit, scale: 'log', truth, because, url,
});

const harmonic = (n: number) => { let s = 0; for (let i = 1; i <= n; i++) s += 1 / i; return s; };

export const BANK: BankItem[] = [
  math('m01', 'A layer is hit once in 100 years on average. What is the chance it is hit at least once in the next 10 years?', '%', 100 * (1 - 0.99 ** 10), '1 − 0.99^10. Close to 10%, but not quite.'),
  cat('c01', 'What did Hurricane Sandy (2012) cost the United States, in 2024 dollars?', '$bn', 88.5, 'NOAA NCEI, costliest US tropical cyclones, CPI-adjusted to 2024.', NCEI),
  math('m02', 'How many years must you wait for an even chance of seeing a 1-in-100-year event?', 'years', Math.log(0.5) / Math.log(0.99), 'ln 0.5 ÷ ln 0.99. The return period is a mean, and the median wait is shorter.'),
  cat('c02', 'How many structures did the Camp Fire (California, 2018) destroy?', 'structures', 18804, 'CAL FIRE, as reported by ABC7 Los Angeles.', 'https://abc7.com/most-destructive-california-wildfires-in-history/2516857/'),
  math('m03', 'Losses follow a Pareto with tail index α = 1.5. How many times larger is the 1-in-100 loss than the 1-in-10 loss?', '×', 10 ** (1 / 1.5), '10^(1/α).'),
  { id: 'k01', topic: 'Casualty record', text: 'How many US jury verdicts of $10m or more against corporate defendants did Marathon Strategies count for 2024?', unit: 'verdicts', scale: 'log', truth: 135, because: 'Marathon Strategies, as reported by Insurance Journal. Up 52% on 2023.', url: 'https://www.insurancejournal.com/news/national/2025/05/22/824792.htm' },
  math('m04', 'Losses follow a Pareto with α = 1.5. What share of the total comes from the largest 20% of losses?', '%', 100 * 0.2 ** (1 - 1 / 1.5), '0.2^(1 − 1/α). The famous 80/20 split needs α near 1.16.'),
  cat('c03', 'What was the highest storm surge recorded in Hurricane Katrina (2005)?', 'feet', 27.8, 'National Hurricane Center report on Katrina: 27.8 ft at Pass Christian, Mississippi.', 'https://www.nhc.noaa.gov/data/tcr/AL122005_Katrina.pdf'),
  math('m05', 'You have seen no losses in 20 years. What is the highest annual frequency still consistent with that at 95% confidence?', 'per year', -Math.log(0.05) / 20, '−ln 0.05 ÷ 20, the "rule of three". Clean experience proves less than it seems to.'),
  cat('c04', 'How many separate billion-dollar weather and climate disasters did NOAA record in the United States from 1980 to 2024?', 'events', 403, 'NOAA NCEI Billion-Dollar Disasters, in 2024 dollars.', 'https://www.ncei.noaa.gov/access/billions/'),
  math('m06', 'How many losses must you observe to be 95% sure at least one exceeds the true 99th percentile?', 'losses', Math.ceil(Math.log(0.05) / Math.log(0.99)), 'ln 0.05 ÷ ln 0.99, rounded up.'),
  cat('c05', 'What were global insured losses from natural catastrophes in 2024?', '$bn', 137, 'Swiss Re Institute, sigma 1/2025.', 'https://www.swissre.com/institute/research/sigma-research/sigma-2025-01-natural-catastrophes-trend.html'),
  math('m07', 'Inflation adds 10% to every ground-up loss. Losses are Pareto with α = 1.5 and start well below your layer. By how much does the expected loss to a $10m excess $10m layer rise?', '%', 100 * (1.1 ** 1.5 - 1), '1.1^α − 1. A fixed layer is geared to inflation.'),
  cat('c06', 'What did Hurricane Andrew (1992) cost, in the dollars of the day?', '$bn', 27, 'NOAA NCEI, unadjusted cost. The 2024-dollar figure is $60.5bn.', NCEI),
  math('m08', 'A lognormal has σ = 2. How many times larger is its mean than its median?', '×', Math.exp(2), 'e^(σ²/2).'),
  { id: 'k02', topic: 'Casualty record', text: 'What was the combined value of those 2024 verdicts of $10m or more?', unit: '$bn', scale: 'log', truth: 31.3, because: 'Marathon Strategies, as reported by Insurance Journal. Up 116% on 2023.', url: 'https://www.insurancejournal.com/news/national/2025/05/22/824792.htm' },
  math('m09', 'You write 50 independent zones, each with a 1% annual chance of breaching its limit. What is the chance that at least one does so this year?', '%', 100 * (1 - 0.99 ** 50), '1 − 0.99^50. Rare events are common in a portfolio.'),
  cat('c07', 'What was the highest rainfall total recorded in Hurricane Harvey (2017)?', 'inches', 60.58, 'National Weather Service, Lake Charles: 60.58 inches near Nederland, Texas.', 'https://www.weather.gov/lch/2017harvey'),
  math('m10', 'In a stable climate, how many record-breaking years would you expect in a century of annual maxima?', 'records', harmonic(100), '1 + 1/2 + … + 1/100. The first year counts as a record.'),
  cat('c08', 'How many people did the Joplin, Missouri tornado kill in May 2011?', 'deaths', 158, 'NOAA National Severe Storms Laboratory.', 'https://www.nssl.noaa.gov/about/history/2011'),
  math('m11', 'Twelve independent forecasts each have a 90% chance of being right. What is the chance that all twelve are?', '%', 100 * 0.9 ** 12, '0.9^12. If every one of your ranges always holds, they are probably too wide.'),
  cat('c09', 'What insured loss did the Northridge earthquake (1994) cause, in the dollars of the day?', '$bn', 15.3, 'Insurance Information Institute, via Insurance Journal.', 'https://www.insurancejournal.com/news/west/2014/01/17/317586.htm'),
  math('m12', 'A generalised Pareto has ξ = 0.5. How many times larger is the 1-in-1,000 excess than the 1-in-100 excess?', '×', (Math.sqrt(1000) - 1) / (Math.sqrt(100) - 1), '(1000^ξ − 1) ÷ (100^ξ − 1).'),
  { id: 'k03', topic: 'Casualty record', text: 'How many of those 2024 verdicts reached $100m or more?', unit: 'verdicts', scale: 'log', truth: 49, because: 'Marathon Strategies, as reported by Insurance Journal.', url: 'https://www.insurancejournal.com/news/national/2025/05/22/824792.htm' },
  math('m13', 'A lognormal has σ = 2. What share of the total comes from the largest 1% of losses?', '%', 37.2224, '1 − Φ(2.326 − σ).'),
  cat('c10', 'What did Hurricane Ian (2022) cost, in 2024 dollars?', '$bn', 119.6, 'NOAA NCEI, CPI-adjusted to 2024.', NCEI),
  math('m14', 'Severity trend runs at 7% a year. By what factor do losses grow over 10 years?', '×', 1.07 ** 10, '1.07^10.'),
  cat('c11', 'What maximum sustained wind did Hurricane Patricia (2015) reach?', 'knots', 185, 'National Hurricane Center report on Patricia.', 'https://www.nhc.noaa.gov/data/tcr/EP202015_Patricia.pdf'),
  math('m15', 'After 50 years of stable records, what is the chance that next year sets a new high?', '%', 100 / 51, '1/51. Every year is equally likely to be the largest of the 51.'),
  cat('c12', 'How many named storms formed in the 2020 Atlantic hurricane season?', 'storms', 30, 'NOAA. The previous record was 28, in 2005.', 'https://www.noaa.gov/news/record-breaking-atlantic-hurricane-season-draws-to-end'),
  math('m16', 'Losses are normal. How rare is a loss more than four standard deviations above the mean? Give N in "1 in N".', '1 in N', 31574.4, '1 ÷ (1 − Φ(4)). Few real loss processes are this kind.'),
  cat('c13', 'What did Hurricane Helene (2024) cost?', '$bn', 78.7, 'NOAA NCEI.', NCEI),
  math('m17', 'Losses arrive at 0.5 a year. What is the chance of two or more in one year?', '%', 100 * (1 - 1.5 * Math.exp(-0.5)), '1 − e^(−0.5)(1 + 0.5).'),
  cat('c14', 'At least how many people did the Tri-State tornado of March 1925 kill?', 'deaths', 695, 'National Weather Service Heritage.', 'https://vlab.noaa.gov/web/nws-heritage/-/the-tri-state-tornado-of-1925'),
  math('m18', 'Losses above $1m are Pareto with α = 2. What share of the expected cost above $1m lies above $10m?', '%', 10, '(1/10)^(α − 1).'),
  cat('c15', 'What economic loss did natural catastrophes cause worldwide in 2024?', '$bn', 318, 'Swiss Re Institute, sigma 1/2025.', 'https://www.swissre.com/institute/research/sigma-research/sigma-2025-01-natural-catastrophes-trend.html'),
  math('m19', 'A lognormal has σ = 1. What is its coefficient of variation?', '%', 100 * Math.sqrt(Math.E - 1), '√(e^(σ²) − 1).'),
  cat('c16', 'What did Hurricane Ike (2008) cost, in 2024 dollars?', '$bn', 43.2, 'NOAA NCEI, CPI-adjusted to 2024.', NCEI),
  math('m20', 'Independent 1-in-200-year events threaten two companies. What is the chance that at least one is hit within 10 years?', '%', 100 * (1 - 0.995 ** 20), '1 − 0.995^20.'),
  cat('c17', 'How many billion-dollar weather and climate disasters did NOAA record in the United States in 2023 alone?', 'events', 28, 'NOAA NCEI. The total for 1980 to 2024 was 403.', 'https://www.ncei.noaa.gov/access/billions/'),
];
