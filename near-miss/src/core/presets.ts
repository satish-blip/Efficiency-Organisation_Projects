import { PLACES } from './describe.ts';
import type { Case, Loc } from './model.ts';
import { rng } from './record.ts';

const book = (names: string[], kinds: string[], lo: number, hi: number, ded: number, seed: number): Loc[] => {
  const u = rng(seed);
  return names.flatMap((n) => {
    const [name, st, count] = n.split(',');
    const p = PLACES.find((q) => q.name === name && q.st === st);
    if (!p) throw Error(`No place called ${n}`);
    return Array.from({ length: Number(count ?? 1) }, () => ({
      name: `${name} ${kinds[(u() * kinds.length) | 0]}`,
      lat: Math.round((p.lat + (u() - 0.5) * 0.04) * 1e3) / 1e3, lon: Math.round((p.lon + (u() - 0.5) * 0.04) * 1e3) / 1e3,
      tiv: Math.round(lo * (hi / lo) ** u()), ded,
    }));
  });
};
const base = { v: 1 as const, example: true, from: 1950, lead: 48 as const, damage: 1, log: [] };
export const PRESETS: Case[] = [
  { ...base, id: 'atlantic-condos', name: 'Carolina and Virginia condominiums', kind: 'book', about: 'Beachfront associations from Savannah to Virginia Beach.', attach: 30, limit: 40,
    locs: book(['Savannah,GA,2', 'Hilton Head Island,SC,3', 'Beaufort,SC', 'Charleston,SC,4', 'Georgetown,SC', 'Myrtle Beach,SC,5', 'Wilmington,NC,3', 'Jacksonville,NC', 'Morehead City,NC,2', 'New Bern,NC', 'Cape Hatteras,NC', 'Kill Devil Hills,NC,2', 'Virginia Beach,VA,4', 'Norfolk,VA,2'], ['Dunes Association', 'Sound Towers', 'Pier Condominiums', 'Marsh Villas'], 12, 80, 0.02, 31) },
  { ...base, id: 'florida-hotels', name: 'Florida hotels', kind: 'book', about: 'A hotel group with 40 properties, two thirds of them within sight of the Gulf or the Atlantic.', attach: 50, limit: 50,
    locs: book(['Tampa,FL,3', 'St. Petersburg,FL,3', 'Clearwater,FL,3', 'Sarasota,FL,2', 'Punta Gorda,FL', 'Fort Myers,FL,3', 'Naples,FL,2', 'Marco Island,FL', 'Key West,FL,2', 'Marathon,FL', 'Homestead,FL', 'Miami,FL,5', 'Fort Lauderdale,FL,3', 'West Palm Beach,FL,2', 'Vero Beach,FL', 'Melbourne,FL', 'Daytona Beach,FL,2', 'Jacksonville,FL,2', 'Pensacola,FL', 'Panama City,FL'], ['Harbour Hotel', 'Bay Resort', 'Beach House', 'Grand', 'Quay Hotel'], 18, 120, 0.03, 11) },
  { ...base, id: 'gulf-warehouses', name: 'Gulf logistics', kind: 'book', about: 'Warehouses and cold stores serving the ports between Brownsville and Mobile.', attach: 40, limit: 60,
    locs: book(['Brownsville,TX', 'Corpus Christi,TX,3', 'Port Lavaca,TX', 'Freeport,TX,2', 'Galveston,TX,3', 'Houston,TX,6', 'Port Arthur,TX,2', 'Beaumont,TX,2', 'Lake Charles,LA,2', 'Lafayette,LA', 'Morgan City,LA', 'Houma,LA', 'New Orleans,LA,4', 'Gulfport,MS,2', 'Biloxi,MS', 'Mobile,AL,3'], ['Distribution Centre', 'Cold Store', 'Terminal', 'Freight Depot'], 15, 95, 0.02, 23) },
  { ...base, id: 'northeast-campuses', name: 'North-east campuses', kind: 'book', about: 'University and hospital estates where hurricanes are rare and values are large.', attach: 25, limit: 75, from: 1900,
    locs: book(['Atlantic City,NJ', 'New York,NY,4', 'Hampton Bays,NY,2', 'Montauk,NY', 'New Haven,CT,3', 'Newport,RI,2', 'Providence,RI,3', 'New Bedford,MA', 'Hyannis,MA', 'Boston,MA,4', 'Portland,ME'], ['Campus', 'Teaching Hospital', 'Research Park', 'Medical Centre'], 60, 420, 0.01, 47) },
  { ...base, id: 'us-coast', name: 'The whole US coast', kind: 'coast', about: 'An index of all residential value within about 200 miles of the sea, scaled to published economic losses.', attach: 50000, limit: 50000, locs: [] },
];
export const preset = (id: string): Case => structuredClone(PRESETS.find((p) => p.id === id)!);
