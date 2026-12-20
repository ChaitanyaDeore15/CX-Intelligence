const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'sample_data');
if (!fs.existsSync(dir)) {
  fs.mkdirSync(dir, { recursive: true });
}

// Deterministic PRNG (mulberry32) so benchmark numbers are reproducible
function createRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted(rng, items) {
  const total = items.reduce((sum, x) => sum + x.weight, 0);
  let r = rng() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item.value;
  }
  return items[items.length - 1].value;
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

const rng = createRng(20261221);

// Comment libraries aligned to clear dissatisfaction drivers & positive/neutral signals
const PERF_NEGATIVE_COMMENTS = [
  'Mobile app crashes every time I export a dashboard to PDF during client reviews.',
  'System freezes whenever we apply more than four filters on large surveys.',
  'Frequent query timeout errors and sluggish loading across peak business hours.',
  'Unexpected downtime during month-end reporting caused major delays for our team.',
  'App performance has become slow after the latest update and crashes on iOS.',
  'Dashboard charts freeze and throw 500 error pages when loading regional slices.',
  'Very sluggish page transitions and repeated crash loops on mobile.',
  'Report downloads hang and time out on datasets over a few hundred rows.',
];

const BILLING_NEGATIVE_COMMENTS = [
  'Unexpected billing charges appeared on our monthly invoice without clear breakdown.',
  'Invoice discrepancies occurred twice this quarter and fee transparency is poor.',
  'Pricing tier upgrade caused confusing overage charges on our latest bill.',
  'Billing statement is missing itemized details and invoice correction takes too long.',
  'Frustrating renewal fee surprise and unclear pricing documentation.',
  'Still waiting on a refund for duplicate invoice charges from last month.',
];

const SUPPORT_NEGATIVE_COMMENTS = [
  'Customer support wait times degraded from hours to four days on critical tickets.',
  'Still waiting for a support representative to respond to our escalation ticket.',
  'Support agent gave generic instructions and slow response time blocked launch.',
  'Very frustrating waiting days for customer support to answer basic setup questions.',
  'Support ticket resolution is far too slow for urgent production issues.',
];

const API_NEGATIVE_COMMENTS = [
  'REST API documentation is outdated and webhook examples fail with broken syntax.',
  'Salesforce integration keeps dropping sync and export formatting misses dates.',
];

const NEUTRAL_COMMENTS = [
  'Solid core tool for quarterly tracking, gets the reporting done adequately.',
  'Standard capabilities overall; we are still evaluating adoption across teams.',
  'Works well enough for routine check-ins, nothing exceptional to highlight.',
  'Acceptable platform for basic survey aggregation and dashboard checks.',
  'Average experience so far; team is gradually moving spreadsheets over.',
  'Used the workspace twice this month to review regional satisfaction scores.',
];

const POSITIVE_COMMENTS = [
  'The intuitive dashboard layout makes segment tracking effortless for our team.',
  'Amazing platform with smooth onboarding and fast interactive visualizations.',
  'Customer support resolved our ticket in under 20 minutes — very helpful agent!',
  'Phenomenal workflow efficiency and our account manager is exceptionally proactive.',
  'Great dependable analytics that saved our team five hours every single week.',
  'Clean UI, love the automated insights before our executive quarterly review.',
  'Excellent Salesforce integration and easy CSV setup for our analysts.',
  'Best CX reporting tool we have used — fast, intuitive, and accurate.',
];

// 1. Realistic 600-row Omnichannel Survey (clear worst region: EMEA, worst product: Mobile App, top 3 drivers)
const f1 = ['response_id,date,nps_score,csat_score,comment,product,region,customer_type'];
const totalF1 = 600;
const startMs = new Date('2026-07-01T00:00:00Z').getTime();
const endMs = new Date('2026-09-30T00:00:00Z').getTime();

for (let i = 1; i <= totalF1; i++) {
  const region = pickWeighted(rng, [
    { value: 'North America', weight: 32 },
    { value: 'EMEA', weight: 28 },
    { value: 'APAC', weight: 22 },
    { value: 'LATAM', weight: 18 },
  ]);

  const product = pickWeighted(rng, [
    { value: 'Enterprise Suite', weight: 30 },
    { value: 'Mobile App', weight: 28 },
    { value: 'Analytics Cloud', weight: 24 },
    { value: 'Billing Portal', weight: 18 },
  ]);

  const tier = pickWeighted(rng, [
    { value: 'Enterprise', weight: 34 },
    { value: 'Mid-Market', weight: 33 },
    { value: 'SMB', weight: 23 },
    { value: 'Startup', weight: 10 },
  ]);

  // Base detractor probability varies realistically by region, product, and tier
  let detractorProb = 0.22;
  if (region === 'EMEA') detractorProb += 0.28;
  else if (region === 'LATAM') detractorProb += 0.08;
  else if (region === 'North America') detractorProb -= 0.08;

  if (product === 'Mobile App') detractorProb += 0.26;
  else if (product === 'Billing Portal') detractorProb += 0.16;
  else if (product === 'Enterprise Suite') detractorProb -= 0.1;

  if (tier === 'SMB') detractorProb += 0.08;

  detractorProb = Math.max(0.08, Math.min(0.82, detractorProb));
  const passiveProb = 0.20;
  const roll = rng();

  let nps;
  let csat;
  let commentText;

  if (roll < detractorProb) {
    nps = pick(rng, [0, 1, 2, 2, 3, 3, 4, 4, 5, 6]);
    csat = pick(rng, [1, 1, 2, 2, 2, 3]);
    // Choose dissatisfaction driver realistically tied to product / volume
    if (product === 'Billing Portal' && rng() < 0.72) {
      commentText = pick(rng, BILLING_NEGATIVE_COMMENTS);
    } else if (product === 'Mobile App' && rng() < 0.72) {
      commentText = pick(rng, PERF_NEGATIVE_COMMENTS);
    } else {
      commentText = pickWeighted(rng, [
        { value: pick(rng, PERF_NEGATIVE_COMMENTS), weight: 46 },
        { value: pick(rng, BILLING_NEGATIVE_COMMENTS), weight: 28 },
        { value: pick(rng, SUPPORT_NEGATIVE_COMMENTS), weight: 19 },
        { value: pick(rng, API_NEGATIVE_COMMENTS), weight: 7 },
      ]);
    }
  } else if (roll < detractorProb + passiveProb) {
    nps = pick(rng, [7, 7, 8, 8, 8]);
    csat = pick(rng, [3, 3, 4, 4]);
    commentText = pick(rng, NEUTRAL_COMMENTS);
  } else {
    nps = pick(rng, [9, 9, 10, 10, 10]);
    csat = pick(rng, [4, 5, 5, 5]);
    commentText = pick(rng, POSITIVE_COMMENTS);
  }

  const ts = startMs + Math.floor(rng() * (endMs - startMs));
  const dateStr = new Date(ts).toISOString().split('T')[0];
  const escapedComment = `"${commentText.replace(/"/g, '""')}"`;

  f1.push(`RESP-${String(i).padStart(4, '0')},${dateStr},${nps},${csat},${escapedComment},${product},${region},${tier}`);
}
fs.writeFileSync(path.join(dir, '1_enterprise_omnichannel_500_rows.csv'), f1.join('\n'));

// 2. NPS-Only Dataset (200 rows)
const products = ['Enterprise Suite', 'Mobile App', 'Analytics Cloud', 'Billing Portal'];
const regions = ['North America', 'EMEA', 'APAC', 'LATAM'];
const f2 = ['survey_id,submission_date,net_promoter_score,feedback,product_line,geo_location'];
for (let i = 1; i <= 200; i++) {
  const p = pick(rng, products);
  const r = pick(rng, regions);
  const isNeg = r === 'EMEA' ? rng() < 0.6 : rng() < 0.25;
  const nps = isNeg ? pick(rng, [1, 2, 3, 4, 5]) : rng() < 0.3 ? pick(rng, [7, 8]) : pick(rng, [9, 10]);
  const text = isNeg ? pick(rng, [...PERF_NEGATIVE_COMMENTS, ...BILLING_NEGATIVE_COMMENTS]) : nps <= 8 ? pick(rng, NEUTRAL_COMMENTS) : pick(rng, POSITIVE_COMMENTS);
  const d = new Date(2026, 8, (i % 28) + 1).toISOString().split('T')[0];
  f2.push(`NPS-${i},${d},${nps},"${text.replace(/"/g, '""')}",${p},${r}`);
}
fs.writeFileSync(path.join(dir, '2_nps_only_dataset.csv'), f2.join('\n'));

// 3. CSAT-Only Dataset (150 rows)
const f3 = ['ticket_id,date,satisfaction_rating,comment,service_type'];
for (let i = 1; i <= 150; i++) {
  const isNeg = rng() < 0.35;
  const csat = isNeg ? pick(rng, [1, 2]) : pick(rng, [3, 4, 4, 5, 5]);
  const text = isNeg ? pick(rng, SUPPORT_NEGATIVE_COMMENTS) : csat === 3 ? pick(rng, NEUTRAL_COMMENTS) : pick(rng, POSITIVE_COMMENTS);
  const d = new Date(2026, 8, (i % 28) + 1).toISOString().split('T')[0];
  f3.push(`CSAT-${i},${d},${csat},"${text.replace(/"/g, '""')}",Customer Support`);
}
fs.writeFileSync(path.join(dir, '3_csat_only_dataset.csv'), f3.join('\n'));

// 4. Validation & Error Boundary Test
const f4 = [
  'response_id,date,nps_score,csat_score,comment,product,region,customer_type',
  'ERR-001,2026-09-01,15,5,"Out of range NPS score (15, should be flagged as ERROR)",Mobile App,EMEA,Enterprise',
  'ERR-002,2026-09-02,-4,4,"Negative NPS score (-4, should be flagged as ERROR)",Mobile App,EMEA,Enterprise',
  'ERR-003,2026-09-03,8,9,"Out of range CSAT rating (9 on 1-5 scale, flagged as ERROR)",Analytics Cloud,North America,SMB',
  'ERR-004,bad-date-format,10,5,"Unparseable date string (flagged as WARNING)",Analytics Cloud,North America,SMB',
  'DUP-001,2026-09-05,10,5,"Duplicate response identifier 1st instance",Enterprise Suite,APAC,Enterprise',
  'DUP-001,2026-09-06,9,4,"Duplicate response identifier 2nd instance",Enterprise Suite,APAC,Enterprise',
  'OK-001,2026-09-07,10,5,"Completely valid record for comparison",Enterprise Suite,North America,Enterprise',
];
fs.writeFileSync(path.join(dir, '4_validation_edge_cases.csv'), f4.join('\n'));

// 5. High-Volume Performance Benchmark (2,500 rows)
const f5 = ['response_id,date,nps_score,csat_score,comment,product,region,customer_type'];
const tiers = ['Enterprise', 'Mid-Market', 'SMB', 'Startup'];
for (let i = 1; i <= 2500; i++) {
  const p = pick(rng, products);
  const r = pick(rng, regions);
  const t = pick(rng, tiers);
  const isNeg = r === 'EMEA' || p === 'Mobile App' ? rng() < 0.55 : rng() < 0.2;
  const nps = isNeg ? pick(rng, [0, 1, 2, 3, 4, 5, 6]) : rng() < 0.25 ? pick(rng, [7, 8]) : pick(rng, [9, 10]);
  const csat = isNeg ? pick(rng, [1, 2]) : nps <= 8 ? pick(rng, [3, 4]) : pick(rng, [4, 5, 5]);
  const text = isNeg
    ? pick(rng, [...PERF_NEGATIVE_COMMENTS, ...BILLING_NEGATIVE_COMMENTS, ...SUPPORT_NEGATIVE_COMMENTS])
    : nps <= 8
    ? pick(rng, NEUTRAL_COMMENTS)
    : pick(rng, POSITIVE_COMMENTS);
  const d = new Date(2026, 6 + (i % 3), (i % 28) + 1).toISOString().split('T')[0];
  f5.push(`PERF-${i},${d},${nps},${csat},"${text.replace(/"/g, '""')}",${p},${r},${t}`);
}
fs.writeFileSync(path.join(dir, '5_performance_benchmark_2500_rows.csv'), f5.join('\n'));

console.log('Generated realistic datasets (1_enterprise_omnichannel_500_rows.csv has 600 rows).');
