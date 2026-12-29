/** The categories money is sorted into, and what Sundial recognises by itself. */
import type { CustomTag, OweType, OwnType, TagGroup } from '@/types/finance';

export interface Tag {
  id: string;
  name: string;
  group: TagGroup;
  custom?: boolean;
}

export const GROUP_LABEL: Record<TagGroup, string> = { income: 'Money in', needs: 'Needs', wants: 'Wants', savings: 'Savings', move: 'Not counted' };
export const GROUP_COLOR: Record<TagGroup | 'unsorted', string> = { income: '#0d74ce', needs: '#5b5bd6', wants: '#f76b15', savings: '#12a594', move: '#8b8d98', unsorted: '#8b8d98' };
export const GROUP_ORDER: TagGroup[] = ['income', 'needs', 'wants', 'savings', 'move'];

export const TAGS: Tag[] = [
  { id: 'salary', name: 'Salary', group: 'income' },
  { id: 'interest', name: 'Interest and dividends', group: 'income' },
  { id: 'rent-in', name: 'Rent received', group: 'income' },
  { id: 'refund', name: 'Refunds and cashback', group: 'income' },
  { id: 'income', name: 'Other income', group: 'income' },

  { id: 'home', name: 'Rent and home', group: 'needs' },
  { id: 'loan', name: 'Loan payments', group: 'needs' },
  { id: 'groceries', name: 'Groceries', group: 'needs' },
  { id: 'bills', name: 'Bills and utilities', group: 'needs' },
  { id: 'phone', name: 'Phone and internet', group: 'needs' },
  { id: 'transport', name: 'Fuel and transport', group: 'needs' },
  { id: 'insurance', name: 'Insurance', group: 'needs' },
  { id: 'health', name: 'Health', group: 'needs' },
  { id: 'education', name: 'Education', group: 'needs' },
  { id: 'family', name: 'Family support', group: 'needs' },
  { id: 'tax', name: 'Taxes and bank fees', group: 'needs' },

  { id: 'eating', name: 'Eating out', group: 'wants' },
  { id: 'shopping', name: 'Shopping', group: 'wants' },
  { id: 'fun', name: 'Fun and subscriptions', group: 'wants' },
  { id: 'travel', name: 'Travel and holidays', group: 'wants' },
  { id: 'gifts', name: 'Gifts and giving', group: 'wants' },
  { id: 'cash', name: 'Cash withdrawals', group: 'wants' },
  { id: 'card', name: 'Credit card bill', group: 'wants' },
  { id: 'other', name: 'Other spending', group: 'wants' },

  { id: 'invest', name: 'Investments', group: 'savings' },
  { id: 'pension', name: 'Retirement savings', group: 'savings' },
  { id: 'deposit', name: 'Deposits', group: 'savings' },

  { id: 'transfer', name: 'Between my accounts', group: 'move' },
];

export const allTags = (custom: CustomTag[]): Tag[] => [...TAGS, ...custom.map((t) => ({ id: t.id, name: t.name, group: t.group, custom: true }))];

/** Names used for the same thing in other people's spreadsheets. */
const ALIASES: [RegExp, string][] = [
  [/^(emi|car emi|home loan|loans?|mortgage)$/, 'loan'],
  [/^(rent|house rent|housing)$/, 'home'],
  [/^(home and kitchen|grocery|food|supermarket)$/, 'groceries'],
  [/^(food delivery.*|dining.*|restaurants?|eating out|food (and|&) drinks?)$/, 'eating'],
  [/^(utilities|bills|electricity)$/, 'bills'],
  [/^(wifi.*|phone|mobile|internet|post ?paid|telecom)$/, 'phone'],
  [/^(car fuel|fuel|transport|transportation|travel (and|&) transport|commute)$/, 'transport'],
  [/^(.*insurance)$/, 'insurance'],
  [/^(medical|healthcare|health|pharmacy)$/, 'health'],
  [/^(credit card payments?|card payments?)$/, 'card'],
  [/^(monthly expense|atm|cash)$/, 'cash'],
  [/^(entertainment.*|subscriptions?|leisure)$/, 'fun'],
  [/^(investments?|sips?|mutual funds?|stocks)$/, 'invest'],
  [/^(transfers? (in|out)|self transfer|transfers?)$/, 'transfer'],
  [/^(interest|dividends?)$/, 'interest'],
  [/^(rental income)$/, 'rent-in'],
  [/^(refunds?.*|tax refund|cashback|reimbursements?)$/, 'refund'],
  [/^(misc.*|other|others|general|uncategori[sz]ed)$/, 'other'],
  [/^(travel|holidays?|vacation)$/, 'travel'],
];

/** The category a written name means, or null when it is a new one. */
export function tagByName(name: string, tags: Tag[]): string | null {
  const n = name.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!n) return null;
  return tags.find((t) => t.name.toLowerCase() === n)?.id ?? ALIASES.find(([re]) => re.test(n))?.[1] ?? null;
}

/**
 * What a statement line usually is, whichever bank wrote it. First match wins, so the surest signs
 * come first. Whole words only: "RENT" must not match "CURRENT".
 */
const KNOWN: { dir: 'in' | 'out'; tag: string; re: RegExp }[] = [
  { dir: 'in', tag: 'salary', re: /\b(salary|sal credit|payroll|wages)\b/ },
  { dir: 'in', tag: 'refund', re: /\b(\w*refund|cashback|reversal|reversed|itdtax|tax refund|rev-upi)\b/ },
  // Cash the machine did not give out comes back: it lowers the cash category.
  { dir: 'in', tag: 'cash', re: /\b(nwd|atw|eaw)\b/ },
  { dir: 'in', tag: 'interest', re: /\b(interest|int\.? ?pd|int credit|dividend|ach c)\b/ },

  { dir: 'out', tag: 'cash', re: /\b(nwd|atw|eaw|atm|cash withdrawal|cash wdl)\b/ },
  { dir: 'out', tag: 'card', re: /\b(credit ?card|cc ?bill ?pay|ib billpay|billpay|card payment due|cred club|cred\.club|amex|american express|\w+bankcard)\b/ },
  { dir: 'out', tag: 'pension', re: /\b(nps|nps trust|ppf|epf|pension|superannuation|sipp|401k|roth)\b/ },
  { dir: 'out', tag: 'invest', re: /\b(zerodha|groww|indmoney|iccl|indian clearing corp|mutual fund|nse clearing|bse limited|vested|kuvera|upstox|angel one|smallcase|sip|vanguard|fidelity|trading ?212|robinhood|coinbase)\b/ },
  { dir: 'out', tag: 'deposit', re: /\b(fixed deposit|fd booked|fd through|recurring deposit|rd installment|rd instalment)\b/ },
  { dir: 'out', tag: 'insurance', re: /\b(insuran\w*|insura|insur|insu|life ins|general ins|lic|lic of india|lombard|star health|niva bupa|policybazaar|acko|aviva|geico)\b/ },
  { dir: 'out', tag: 'loan', re: /\b(emi|loan|repayment|mortgage)\b/ },
  { dir: 'out', tag: 'groceries', re: /\b(blinkit|zepto\w*|instamart|bigbasket|dmart|avenue supermarts|grofers|reliance fresh|more retail|spencers|supermarket|grocery|groceries|kirana|general sto\w*|provision stores?|tesco|sainsburys?|aldi|lidl|asda|waitrose|walmart|costco|whole foods|trader joes?|kroger|safeway)\b/ },
  { dir: 'out', tag: 'eating', re: /\b(zomato\w*|swiggy\w*|eternal|eatsure|dominos?|mcdonalds?|burger king|burger singh|starbucks|subway|taco bell|pizza hut|pizza|kfc|tim hortons|third wave|blue tokai|barista|costa coffee|cafe coffee day|wow momo|biryani|theobroma|baskin robbins|haldirams?|bikanervala|chaayos|chai point|eatclub|cafe|caffe|restaura\w*|dhaba|bakery|bakers|sweets|mithai|food court|foodcourt|deliveroo|uber ?eats|just eat|doordash|greggs|nandos?|pret a manger|chipotle|dunkin)\b/ },
  { dir: 'out', tag: 'transport', re: /\b(uber|ola|olacabs|rapido|blusmart|fastag|toll|tollway|metro|petrol|petroleum|petro|fuels?|filling|energy sta\w*|service sta\w*|hpcl|iocl|bpcl|indian oil|shell|esso|bp|tfl|parking|trainline|lyft)\b/ },
  { dir: 'out', tag: 'travel', re: /\b(irctc|makemytrip|mmt|goibibo|ixigo\w*|redbus\w*|abhibus|cleartrip|yatra|easemytrip|indigo|interglobe|air india|akasa|spicejet|vistara|airbnb|agoda|booking\.com|expedia|oyo|hotels?|resorts?|airlines?|easyjet|ryanair)\b/ },
  { dir: 'out', tag: 'phone', re: /\b(airtel|jio|bsnl|vodafone|vi postpaid|act fibernet|\w*recharge|broadband|verizon|t-mobile|ee limited|o2|giffgaff|comcast|xfinity)\b/ },
  { dir: 'out', tag: 'bills', re: /\b(electricity|bescom|mseb|tata power|adani|bbps|\w*utility|utilities|gas|water|council tax|octopus energy|british gas|edf|billdesk)\b/ },
  { dir: 'out', tag: 'health', re: /\b(pharma\w*|pharmacy|chemists?|medicos?|medicose|hospital|apollo|medicals?|medplus|clinic|healthcare|dental|diagnostics?|1mg|netmeds|practo|cvs|walgreens|boots)\b/ },
  { dir: 'out', tag: 'fun', re: /\b(netflix|spotify|\w*hotstar\w*|prime video|bookmyshow|youtube|google play|apple\.com|disney|pvr|inox|cinemas?|movies|steam|playstation|patreon)\b/ },
  { dir: 'out', tag: 'shopping', re: /\b(amazon|amzn|flipkart|myntra|ajio|nykaa|meesho|ikea|decathlon|croma|miniso|lenskart|westside|lifestyle|pantaloons|jewell?\w*|garments?|ebay|etsy|zara|target)\b/ },
  { dir: 'out', tag: 'education', re: /\b(school|college|university|tuition|udemy|coursera|byjus?)\b/ },
  { dir: 'out', tag: 'tax', re: /\b([cisu]?gst|income tax|tds|hmrc|irs|service charge|sms charges?|annual fee|bank charges?|rfx \w+ commission|forex markup|treasury)\b/ },
  { dir: 'out', tag: 'home', re: /\b(rent|landlord|maintenance|society)\b/ },
];

/** Addresses payment apps use for each kind of bill. Some banks cover all but the last letters with stars. */
const BILL_ADDRESSES = ['GPAY-REPAYMENT', 'GPAY-LOAN', 'GPAY-UTILITY', 'GPAY-ELECTRICITY', 'GPAY-INSURANCE', 'GPAY-CREDITCARD', 'GPAYRECHARGE', 'GPAY-RECHARGE', 'GPAY-TOLL', 'GPAY-FASTAG', 'GOOGLEBBPSUTILITY', 'GPAYREFUND-BILLPAY', 'GPAYBILLPAY'];
const BILL_KINDS: { tag: string; label: string; re: RegExp }[] = [
  { tag: 'refund', label: 'Refunds', re: /REFUND/ },
  { tag: 'loan', label: 'Loan EMIs', re: /REPAYMENT|\bEMI\b|LOAN/ },
  { tag: 'card', label: 'Card bills', re: /CREDIT ?CARD|CC ?BILL|CARD ?BILL/ },
  { tag: 'phone', label: 'Recharges', re: /RECHARGE|PREPAID|POSTPAID/ },
  { tag: 'transport', label: 'Tolls', re: /TOLL|FASTAG/ },
  { tag: 'insurance', label: 'Insurance', re: /INSUR/ },
  { tag: 'bills', label: 'Utility bills', re: /UTILIT|BBPS|ELECTRIC|BILLPAY/ },
];

/** What kind of bill a payment app passed on, from the address it was paid to; null when it does not say. */
export function billPart(text: string): { tag: string; label: string } | null {
  const t = text.toUpperCase();
  const at = t.indexOf('@');
  if (at < 0) return null;
  let address = /[A-Z0-9*._ -]*$/.exec(t.slice(0, at))?.[0] ?? '';
  const covered = /\*+[A-Z0-9._-]*$/.exec(address)?.[0];
  if (covered) {
    const shown = covered.replace(/^\*+/, '');
    address = shown.length < 3 ? '' : (BILL_ADDRESSES.find((a) => a.length === covered.length && a.endsWith(shown)) ?? '');
  }
  const k = BILL_KINDS.find((x) => x.re.test(address));
  return k ? { tag: k.tag, label: k.label } : null;
}

/** Words that point at a category without settling it, such as a surname that is also a trade. Only offered, never used by itself. */
const HINTS: [string, RegExp][] = [
  ['eating', /\b(foods?|kitchen|tea|chai|coffee|juice|snacks?|chaat|chowmein|momos?|rolls?|grill|tandoor\w*|jalpan|bhojnalaya|canteen|caterers?|ice ?cream|gelato|beverages?|brew\w*|bar|pub|diner|eats?)\b/],
  ['transport', /\b(auto\w*|motors?|tyres?|garage|cabs?|taxi|travels?|transport|highways?|tolls?|bus|cng|service st\w*)\b/],
  ['health', /\b(health|wellness|fitness|gym|yoga|optic\w*|opticals?|dentist|dr|labs?|patholog\w*|physio\w*|nursing|skin\w*)\b/],
  ['travel', /\b(hospitality|tourism|tours?|camps?|inn|lodge|homestay|guest ?house|holidays?)\b/],
  ['shopping', /\b(bangles?|fashions?|textiles?|cloth\w*|wool|sarees?|boutique|footwear|shoes?|electronics?|mobiles?|toys?|gift\w*|creations?|cosmetics?|novelty|collections?|emporium|retail)\b/],
  ['groceries', /\b(grocers?|mart|stores?|sto|stor|dairy|milk|fruits?|vegetables?|sabzi|provisions?|wine|liquor|farms?)\b/],
  ['home', /\b(hardware|iron|steel|paints?|furnitur\w*|furnish\w*|sanitary|electricals?|plumb\w*|carpenter|timber|glass|nursery)\b/],
  ['education', /\b(books?|stationer\w*|academy|classes|institute|library|coaching)\b/],
  ['gifts', /\b(florists?|flowers?|temple|mandir|trust|foundation|charit\w*|ngo|gurudwara|church|masjid)\b/],
  ['other', /\b(saloon|salon|unisex|hair|spa|parlour|barber|dry ?clean\w*|drycleaners?|laundry|tailors?|press|print\w*|xerox|photo\w*|courier|courts?)\b/],
  ['tax', /\b(directorate|registrar|municipal\w*|passport|challan|egras)\b/],
];
export const guessByWords = (payee: string): string | null => HINTS.find(([, re]) => re.test(payee.toLowerCase()))?.[0] ?? null;

/** The category of a line from its words alone, or null when nothing is known about it. */
export function recognise(text: string, amount: number, onCard = false): string | null {
  // "amzn-…@" is a shop taking Amazon Pay, not Amazon.
  const t = text.toLowerCase().replace(/\bamzn-\w+@\w+/, ' ').replace(/[_*]/g, ' ');
  const dir = amount >= 0 ? 'in' : 'out';
  // Money into a card account is its bill being paid from your own bank, unless it says refund.
  if (onCard && dir === 'in') return /\b(refund|cashback|reversal|reversed)\b/.test(t) ? 'refund' : /\b(payment|received|thank you|billpay|autopay|neft|imps|upi)\b/.test(t) ? 'transfer' : null;
  const part = billPart(text);
  const fits = part && (dir === 'out') === (part.tag !== 'refund') ? part.tag : null;
  // "Bills" is the vaguest of them: the name of a phone company says more.
  if (fits && fits !== 'bills') return fits;
  return KNOWN.find((k) => k.dir === dir && k.re.test(t))?.tag ?? fits;
}

/* ------------------------------------------------------------------ what you own and owe */

/** The parts of the savings picture, from money you can use today to money for much later. */
export type SavingsPart = 'ready' | 'growing' | 'later';
export const PART_META: Record<SavingsPart, { label: string; about: string; color: string }> = {
  ready: { label: 'Ready to use', about: 'Money you can reach within days', color: '#0d74ce' },
  growing: { label: 'Growing', about: 'Invested, best left for some years', color: '#12a594' },
  later: { label: 'For later life', about: 'Retirement money, mostly locked', color: '#8e4ec6' },
};

/** `growth` is a cautious long-run guess in % a year, which the person can change on every item. */
export const OWN_META: Record<OwnType, { label: string; hint: string; part: SavingsPart | null; growth: number; color: string }> = {
  cash: { label: 'Bank and cash', hint: 'Current and savings accounts', part: 'ready', growth: 3, color: '#0d74ce' },
  deposit: { label: 'Deposits', hint: 'Fixed and recurring deposits, bonds', part: 'ready', growth: 6, color: '#68b0ee' },
  funds: { label: 'Funds', hint: 'Mutual funds, index funds, ETFs', part: 'growing', growth: 9, color: '#12a594' },
  shares: { label: 'Shares', hint: 'Shares in single companies', part: 'growing', growth: 9, color: '#2b9a66' },
  gold: { label: 'Gold', hint: 'Jewellery, coins, gold bonds', part: 'growing', growth: 6, color: '#d4a017' },
  retirement: { label: 'Retirement', hint: 'EPF, PPF, NPS, pension, 401(k)', part: 'later', growth: 7, color: '#8e4ec6' },
  property: { label: 'Property', hint: 'Homes and land', part: null, growth: 5, color: '#ad7f58' },
  other: { label: 'Other things', hint: 'Car, business, money lent', part: null, growth: 0, color: '#8b8d98' },
};

export const OWE_META: Record<OweType, { label: string }> = {
  home: { label: 'Home loan' },
  car: { label: 'Car loan' },
  education: { label: 'Education loan' },
  personal: { label: 'Personal loan' },
  card: { label: 'Credit card' },
  loan: { label: 'Other loan' },
};
