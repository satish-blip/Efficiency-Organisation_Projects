/* ============================================================================
   Learn SAS in 3 Hours — Realistic UK Insurance & Actuarial Datasets
   Namespace: window.SASLearn.DATASETS
   ============================================================================ */
(function () {
  window.SASLearn = window.SASLearn || {};

  const DATASETS = {
    customers: {
      name: 'customers',
      library: 'WORK',
      description: '10 retail insurance policyholders with region, age, tenure, and customer segment.',
      sortedBy: [],
      columns: [
        { name: 'customer_id', type: 'char', label: 'Customer ID' },
        { name: 'full_name', type: 'char', label: 'Full Name' },
        { name: 'age', type: 'num', label: 'Age' },
        { name: 'region', type: 'char', label: 'UK Region' },
        { name: 'tenure_years', type: 'num', label: 'Tenure (Yrs)' },
        { name: 'segment', type: 'char', label: 'Segment' }
      ],
      rows: [
        { customer_id: 'C001', full_name: 'Amelia Clarke', age: 34, region: 'London', tenure_years: 4, segment: 'Premier' },
        { customer_id: 'C002', full_name: 'Oliver Wright', age: 47, region: 'Midlands', tenure_years: 7, segment: 'Premier' },
        { customer_id: 'C003', full_name: 'Priya Patel', age: 29, region: 'London', tenure_years: 2, segment: 'Standard' },
        { customer_id: 'C004', full_name: 'Liam MacLeod', age: 52, region: 'Scotland', tenure_years: 9, segment: 'Premier' },
        { customer_id: 'C005', full_name: 'Hannah Davies', age: 41, region: 'North', tenure_years: 5, segment: 'Standard' },
        { customer_id: 'C006', full_name: 'Noah Bennett', age: 26, region: 'South', tenure_years: 1, segment: 'Standard' },
        { customer_id: 'C007', full_name: 'Chloe Evans', age: 38, region: 'Midlands', tenure_years: 3, segment: 'Standard' },
        { customer_id: 'C008', full_name: 'George Taylor', age: 61, region: 'South', tenure_years: 12, segment: 'Premier' },
        { customer_id: 'C009', full_name: 'Zara Khan', age: 33, region: 'North', tenure_years: 4, segment: 'Standard' },
        { customer_id: 'C010', full_name: 'Ethan Brooks', age: 45, region: 'Scotland', tenure_years: 6, segment: 'Premier' }
      ]
    },

    policies: {
      name: 'policies',
      library: 'WORK',
      description: '12 personal lines policies across Motor, Home, Pet, and Travel with annual premium, excess, and earned exposure.',
      sortedBy: [],
      columns: [
        { name: 'policy_id', type: 'char', label: 'Policy ID' },
        { name: 'customer_id', type: 'char', label: 'Customer ID' },
        { name: 'product', type: 'char', label: 'Product' },
        { name: 'start_date', type: 'char', label: 'Start Date' },
        { name: 'annual_premium', type: 'num', label: 'Annual Premium (£)' },
        { name: 'excess', type: 'num', label: 'Excess (£)' },
        { name: 'exposure', type: 'num', label: 'Earned Exposure' },
        { name: 'status', type: 'char', label: 'Policy Status' }
      ],
      rows: [
        { policy_id: 'P1001', customer_id: 'C001', product: 'Motor',  start_date: '2025-01-15', annual_premium: 780,  excess: 250, exposure: 1.00, status: 'Active' },
        { policy_id: 'P1002', customer_id: 'C001', product: 'Home',   start_date: '2025-03-01', annual_premium: 420,  excess: 150, exposure: 0.85, status: 'Active' },
        { policy_id: 'P1003', customer_id: 'C002', product: 'Motor',  start_date: '2025-01-01', annual_premium: 920,  excess: 300, exposure: 1.00, status: 'Active' },
        { policy_id: 'P1004', customer_id: 'C003', product: 'Pet',    start_date: '2025-04-10', annual_premium: 310,  excess: 100, exposure: 0.75, status: 'Active' },
        { policy_id: 'P1005', customer_id: 'C004', product: 'Home',   start_date: '2025-02-01', annual_premium: 610,  excess: 200, exposure: 0.92, status: 'Active' },
        { policy_id: 'P1006', customer_id: 'C005', product: 'Motor',  start_date: '2025-05-20', annual_premium: 840,  excess: 250, exposure: 0.62, status: 'Active' },
        { policy_id: 'P1007', customer_id: 'C006', product: 'Travel', start_date: '2025-06-01', annual_premium: 145,  excess: 50,  exposure: 0.50, status: 'Lapsed' },
        { policy_id: 'P1008', customer_id: 'C007', product: 'Motor',  start_date: '2025-01-20', annual_premium: 1120, excess: 350, exposure: 0.95, status: 'Active' },
        { policy_id: 'P1009', customer_id: 'C008', product: 'Home',   start_date: '2025-01-01', annual_premium: 540,  excess: 150, exposure: 1.00, status: 'Active' },
        { policy_id: 'P1010', customer_id: 'C009', product: 'Pet',    start_date: '2025-07-01', annual_premium: 290,  excess: 100, exposure: 0.50, status: 'Active' },
        { policy_id: 'P1011', customer_id: 'C010', product: 'Motor',  start_date: '2025-02-15', annual_premium: 990,  excess: 250, exposure: 0.88, status: 'Active' },
        { policy_id: 'P1012', customer_id: 'C002', product: 'Travel', start_date: '2025-08-01', annual_premium: 180,  excess: 50,  exposure: 0.42, status: 'Lapsed' }
      ]
    },

    claims: {
      name: 'claims',
      library: 'WORK',
      description: '12 insurance claims with amounts, excess, status, and peril. Note: CLM10 has a missing claim_amount (.) and customers C006, C008, C010 have no claims.',
      sortedBy: [],
      columns: [
        { name: 'claim_id', type: 'char', label: 'Claim ID' },
        { name: 'policy_id', type: 'char', label: 'Policy ID' },
        { name: 'customer_id', type: 'char', label: 'Customer ID' },
        { name: 'claim_date', type: 'char', label: 'Claim Date' },
        { name: 'product', type: 'char', label: 'Product' },
        { name: 'claim_amount', type: 'num', label: 'Claim Amount (£)' },
        { name: 'excess', type: 'num', label: 'Excess (£)' },
        { name: 'claim_status', type: 'char', label: 'Status' },
        { name: 'peril', type: 'char', label: 'Peril' }
      ],
      rows: [
        { claim_id: 'CLM01', policy_id: 'P1001', customer_id: 'C001', claim_date: '2025-04-12', product: 'Motor',  claim_amount: 2450, excess: 250, claim_status: 'Settled',  peril: 'Collision' },
        { claim_id: 'CLM02', policy_id: 'P1003', customer_id: 'C002', claim_date: '2025-05-03', product: 'Motor',  claim_amount: 680,  excess: 300, claim_status: 'Settled',  peril: 'Theft' },
        { claim_id: 'CLM03', policy_id: 'P1005', customer_id: 'C004', claim_date: '2025-06-18', product: 'Home',   claim_amount: 4200, excess: 200, claim_status: 'Settled',  peril: 'Flood' },
        { claim_id: 'CLM04', policy_id: 'P1004', customer_id: 'C003', claim_date: '2025-07-02', product: 'Pet',    claim_amount: 490,  excess: 100, claim_status: 'Settled',  peril: 'Medical' },
        { claim_id: 'CLM05', policy_id: 'P1006', customer_id: 'C005', claim_date: '2025-07-19', product: 'Motor',  claim_amount: 1850, excess: 250, claim_status: 'Settled',  peril: 'Collision' },
        { claim_id: 'CLM06', policy_id: 'P1002', customer_id: 'C001', claim_date: '2025-08-11', product: 'Home',   claim_amount: 920,  excess: 150, claim_status: 'Settled',  peril: 'Theft' },
        { claim_id: 'CLM07', policy_id: 'P1008', customer_id: 'C007', claim_date: '2025-08-29', product: 'Motor',  claim_amount: 6100, excess: 350, claim_status: 'Open',     peril: 'Collision' },
        { claim_id: 'CLM08', policy_id: 'P1012', customer_id: 'C002', claim_date: '2025-09-05', product: 'Travel', claim_amount: 340,  excess: 50,  claim_status: 'Rejected', peril: 'Medical' },
        { claim_id: 'CLM09', policy_id: 'P1005', customer_id: 'C004', claim_date: '2025-09-22', product: 'Home',   claim_amount: 1350, excess: 200, claim_status: 'Settled',  peril: 'Fire' },
        { claim_id: 'CLM10', policy_id: 'P1010', customer_id: 'C009', claim_date: '2025-10-04', product: 'Pet',    claim_amount: null, excess: 100, claim_status: 'Open',     peril: 'Medical' },
        { claim_id: 'CLM11', policy_id: 'P1008', customer_id: 'C007', claim_date: '2025-10-17', product: 'Motor',  claim_amount: 1120, excess: 350, claim_status: 'Settled',  peril: 'Theft' },
        { claim_id: 'CLM12', policy_id: 'P1001', customer_id: 'C001', claim_date: '2025-11-08', product: 'Motor',  claim_amount: 410,  excess: 250, claim_status: 'Settled',  peril: 'Collision' }
      ]
    },

    products: {
      name: 'products',
      library: 'WORK',
      description: '4 insurance product reference records with line of business, target loss ratio, and commission rate.',
      sortedBy: ['product'],
      columns: [
        { name: 'product', type: 'char', label: 'Product' },
        { name: 'line_of_business', type: 'char', label: 'Line of Business' },
        { name: 'target_loss_ratio', type: 'num', label: 'Target Loss Ratio' },
        { name: 'commission_rate', type: 'num', label: 'Commission Rate' }
      ],
      rows: [
        { product: 'Home',   line_of_business: 'Property',  target_loss_ratio: 0.62, commission_rate: 0.15 },
        { product: 'Motor',  line_of_business: 'Casualty',  target_loss_ratio: 0.72, commission_rate: 0.12 },
        { product: 'Pet',    line_of_business: 'Specialty', target_loss_ratio: 0.65, commission_rate: 0.18 },
        { product: 'Travel', line_of_business: 'Specialty', target_loss_ratio: 0.55, commission_rate: 0.22 }
      ]
    },

    exposure: {
      name: 'exposure',
      library: 'WORK',
      description: '8 regional actuarial summary records for frequency, severity, burning cost, and loss ratio analysis.',
      sortedBy: [],
      columns: [
        { name: 'region', type: 'char', label: 'Region' },
        { name: 'product', type: 'char', label: 'Product' },
        { name: 'earned_exposure', type: 'num', label: 'Earned Exposure' },
        { name: 'policy_count', type: 'num', label: 'Policies' },
        { name: 'total_premium', type: 'num', label: 'Total Premium (£)' },
        { name: 'claim_count', type: 'num', label: 'Claim Count' },
        { name: 'incurred_claims', type: 'num', label: 'Incurred Claims (£)' }
      ],
      rows: [
        { region: 'London',   product: 'Motor',  earned_exposure: 120.5, policy_count: 135, total_premium: 118400, claim_count: 18, incurred_claims: 79200 },
        { region: 'London',   product: 'Home',   earned_exposure: 95.0,  policy_count: 102, total_premium: 51300,  claim_count: 9,  incurred_claims: 28400 },
        { region: 'Midlands', product: 'Motor',  earned_exposure: 140.0, policy_count: 152, total_premium: 112000, claim_count: 21, incurred_claims: 86500 },
        { region: 'Midlands', product: 'Home',   earned_exposure: 88.5,  policy_count: 94,  total_premium: 42800,  claim_count: 7,  incurred_claims: 19600 },
        { region: 'Scotland', product: 'Motor',  earned_exposure: 76.0,  policy_count: 82,  total_premium: 62500,  claim_count: 10, incurred_claims: 41000 },
        { region: 'Scotland', product: 'Home',   earned_exposure: 64.0,  policy_count: 70,  total_premium: 34200,  claim_count: 8,  incurred_claims: 29100 },
        { region: 'North',    product: 'Motor',  earned_exposure: 110.0, policy_count: 121, total_premium: 89100,  claim_count: 17, incurred_claims: 66300 },
        { region: 'South',    product: 'Travel', earned_exposure: 52.0,  policy_count: 90,  total_premium: 14800,  claim_count: 6,  incurred_claims: 7200 }
      ]
    }
  };

  function cloneDataset(ds) {
    return {
      name: ds.name,
      library: ds.library || 'WORK',
      description: ds.description || '',
      sortedBy: (ds.sortedBy || []).slice(),
      columns: ds.columns.map(c => Object.assign({}, c)),
      rows: ds.rows.map(r => Object.assign({}, r))
    };
  }

  function cloneWorkLibrary() {
    const lib = {};
    Object.keys(DATASETS).forEach(k => {
      lib[k.toLowerCase()] = cloneDataset(DATASETS[k]);
    });
    return lib;
  }

  window.SASLearn.DATASETS = DATASETS;
  window.SASLearn.cloneDataset = cloneDataset;
  window.SASLearn.cloneWorkLibrary = cloneWorkLibrary;
})();
