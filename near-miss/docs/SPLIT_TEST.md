# The split test

Does rewinding a storm mean anything? This rule was fixed before the test was run.

- **Question:** does rewound history predict hurricane-force winds along the coast, in years it has not seen, better than raw history does?
- **Data:** seasons 1900-2025, coastal gates about 50 n mi apart, Texas to Maine. A gate counts a storm when the modelled wind there reaches 64 kt.
- **Method:** 200 random splits of the years into halves. Rates from one half predict the annual rate in the other.
- **Primary score:** mean squared error across gates. **Lead time tested:** 48 h, the default.
- **Pass:** the rewound rate has the lower error in at least 90% of splits.
- **If it fails:** the app says so beside the rewound burn on the Record screen and on the Exhibit, and calls it a stress view, not an estimate.

**Result:** it passed. Rewound history had the lower error in all 200 splits, by 34% on average.
