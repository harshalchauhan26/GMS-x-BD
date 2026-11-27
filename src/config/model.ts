// Schema types and BD defaults. Re-exported from schema.ts. Everything here is JSON-serialisable.
export type FieldType =
  | 'text' | 'longtext' | 'number' | 'currency' | 'percent' | 'date' | 'select'
  | 'multiselect' | 'person' | 'tags' | 'url' | 'checkbox' | 'progress'
  | 'ref'; // link to another line (deal -> target). Added beyond the brief, see DECISIONS.md
export type EntityKey = 'deal' | 'action' | 'subaction' | 'target';
export interface Option { value: string; label: string; color?: string }
export interface FieldDef {
  key: string; label: string; type: FieldType;
  options?: Option[];
  refType?: EntityKey;
  appliesTo: EntityKey[];
  showOnLine: boolean;
  required?: boolean;
  builtin?: boolean;
  hidden?: boolean;
  section?: string; // heading the field sits under on the deal page and in Create (e.g. 'Advertising')
  question?: string; // the onboarding question this field answers: the agent fills it from the call, "Still to ask" lists it while empty
  display?: 'dot' | 'tint'; // select chip style: dot+label (default) or tinted pill (priority)
  showOnStage?: string[]; // only show when the line sits in one of these stage keys
}
export interface EntityDef { key: EntityKey; label: string; plural: string; level: number; fields: string[] }
export interface Stage { key: string; label: string; color: string; kind: 'open' | 'won' | 'lost' | 'blocked' | 'backlog' }
export interface Pipeline { key: string; label: string; entity: 'deal' | 'action'; stages: Stage[] }
export interface AppSchema {
  entities: EntityDef[]; fields: FieldDef[]; pipelines: Pipeline[];
  labels: Record<string, string>;
  /** Which fields drive column totals and the forecast. Config, not code: point these at any currency/percent field. */
  metrics: { value: string; probability: string; color: string };
  /** Bumped when defaults gain things worth adding to an existing workspace (see schema-migrate.ts). */
  version?: number;
}

const opt = (value: string, label: string, color?: string): Option => ({ value, label, color });

const rawFields: FieldDef[] = [
  { key: 'segment', label: 'Segment', type: 'select', builtin: true, showOnLine: false, appliesTo: ['deal', 'target'],
    options: [opt('fashion', 'Fashion Brands', '#D9437E'), opt('d2c', 'D2C', '#1F7F86'), opt('agencies', 'Agencies', '#7B4FD1'), opt('enterprise', 'Enterprise', '#C8571F')] },
  { key: 'priority', label: 'Priority', type: 'select', display: 'tint', builtin: true, showOnLine: true, appliesTo: ['deal', 'action', 'subaction'],
    options: [opt('p1', 'P1', '#B23F1E'), opt('p2', 'P2', '#C98A12'), opt('p3', 'P3', '#3F56C8'), opt('p4', 'P4', '#8A8275')] },
  { key: 'owner', label: 'Owner', type: 'person', builtin: true, showOnLine: true, appliesTo: ['deal', 'action', 'subaction', 'target'] },
  { key: 'target', label: 'Target', type: 'ref', refType: 'target', builtin: true, showOnLine: false, appliesTo: ['deal'] },
  { key: 'due', label: 'Due date', type: 'date', builtin: true, showOnLine: true, appliesTo: ['action', 'subaction', 'target'] },
  { key: 'tags', label: 'Tags', type: 'tags', builtin: true, showOnLine: false, appliesTo: ['deal', 'action', 'subaction'] },
  { key: 'summary', label: 'Summary', type: 'longtext', builtin: true, showOnLine: false, appliesTo: ['deal', 'action', 'target'] },
  { key: 'progress', label: 'Progress', type: 'progress', builtin: true, showOnLine: true, appliesTo: ['deal', 'action'] },
  { key: 'goalMetric', label: 'Measure', type: 'select', showOnLine: false, appliesTo: ['target'],
    options: [opt('value', 'Won value'), opt('count', 'Won deals')] },
  { key: 'goalAmount', label: 'Goal amount', type: 'number', showOnLine: false, appliesTo: ['target'] },
  { key: 'dealValue', label: 'Deal value', type: 'currency', showOnLine: true, appliesTo: ['deal'] },
  { key: 'probability', label: 'Probability', type: 'percent', showOnLine: false, appliesTo: ['deal'] },
  { key: 'expectedClose', label: 'Expected close', type: 'date', showOnLine: true, appliesTo: ['deal'] },
  { key: 'leadSource', label: 'Lead source', type: 'select', showOnLine: false, appliesTo: ['deal'],
    options: [opt('linkedin', 'LinkedIn'), opt('referral', 'Referral'), opt('inbound', 'Inbound'), opt('cold', 'Cold outreach'), opt('event', 'Event')] },
  { key: 'contactName', label: 'Contact name', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'contactEmail', label: 'Contact email', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'website', label: 'Company website', type: 'url', showOnLine: false, appliesTo: ['deal'] },
  { key: 'nextStep', label: 'Next step', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'lastContacted', label: 'Last contacted', type: 'date', showOnLine: false, appliesTo: ['deal'] },
  { key: 'region', label: 'Region', type: 'select', showOnLine: false, appliesTo: ['deal'],
    options: [opt('in', 'India'), opt('us', 'North America'), opt('eu', 'Europe'), opt('me', 'Middle East'), opt('apac', 'APAC')] },
  { key: 'services', label: 'Services interested in', type: 'multiselect', showOnLine: false, appliesTo: ['deal'],
    options: [opt('website', 'Website development'), opt('maintenance', 'Website maintenance'), opt('perf', 'Performance marketing'), opt('push', 'Push marketing (email, WhatsApp)'),
      opt('sales', 'Sales support'), opt('social', 'Social media'), opt('seo', 'SEO'), opt('content', 'Content and shoots'), opt('cro', 'CRO'), opt('crm', 'CRM and email'), opt('shopify', 'Shopify build')] },
  { key: 'needType', label: 'Need', type: 'select', showOnLine: false, appliesTo: ['deal'], options: [opt('revamp', 'Revamp'), opt('fresh', 'Fresh development')] },
  { key: 'platform', label: 'Website platform', type: 'select', showOnLine: false, appliesTo: ['deal'],
    options: [opt('shopify', 'Shopify'), opt('wordpress', 'WordPress'), opt('magento', 'Magento'), opt('other', 'Other'), opt('none', 'No website')] },
  { key: 'monthlySales', label: 'Monthly sales', type: 'currency', showOnLine: false, appliesTo: ['deal'] },
  { key: 'aov', label: 'Average order value', type: 'currency', showOnLine: false, appliesTo: ['deal'] },
  { key: 'roas', label: 'ROAS', type: 'number', showOnLine: false, appliesTo: ['deal'] },
  { key: 'monthlyAdSpend', label: 'Monthly ad spend', type: 'currency', showOnLine: false, appliesTo: ['deal'] },
  { key: 'adPlatforms', label: 'Ad platforms in use', type: 'multiselect', showOnLine: false, appliesTo: ['deal'],
    options: [opt('meta', 'Meta'), opt('google', 'Google'), opt('email', 'Email'), opt('whatsapp', 'WhatsApp'), opt('other', 'Other')] },
  { key: 'previousAgency', label: 'Previous agency', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'marketplaces', label: 'Marketplaces', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'instagram', label: 'Instagram', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  // the rest of the onboarding questionnaire, one field per question
  { key: 'brandAge', label: 'Brand age', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'manufacturing', label: 'Manufacturing', type: 'select', showOnLine: false, appliesTo: ['deal'], options: [opt('own', 'Own manufacturing'), opt('outsourced', 'Outsourced'), opt('both', 'Both')] },
  { key: 'skuCount', label: 'SKUs', type: 'number', showOnLine: false, appliesTo: ['deal'] },
  { key: 'launchesPerYear', label: 'Launches per year', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'bestSellers', label: 'Top categories and best sellers', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'websiteManagedBy', label: 'Website managed by', type: 'select', showOnLine: false, appliesTo: ['deal'], options: [opt('inhouse', 'In-house team'), opt('outsourced', 'Outsourced'), opt('nobody', 'Nobody yet')] },
  { key: 'paymentGateway', label: 'Payment gateway', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'referenceSites', label: 'Reference websites', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'yearlySales', label: 'Yearly sales', type: 'currency', showOnLine: false, appliesTo: ['deal'] },
  { key: 'adsBefore', label: 'Ran Meta or Google ads before', type: 'select', showOnLine: false, appliesTo: ['deal'], options: [opt('yes', 'Yes'), opt('no', 'No')] },
  { key: 'inhouseMarketing', label: 'In-house marketing team', type: 'select', showOnLine: false, appliesTo: ['deal'], options: [opt('yes', 'Yes'), opt('partly', 'Partly'), opt('no', 'No')] },
  { key: 'socialManagedBy', label: 'Social media managed by', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'salesQueriesBy', label: 'Sales queries handled by', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'mbos', label: 'MBOs', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'influencers', label: 'Influencer collaborations', type: 'text', showOnLine: false, appliesTo: ['deal'] },
  { key: 'waitingOn', label: 'Waiting on', type: 'select', showOnLine: true, appliesTo: ['action', 'subaction'], options: [opt('client', 'Client', '#C98A12'), opt('growify', 'Growify', '#3F56C8')] },
  { key: 'lostReason', label: 'Lost reason', type: 'select', showOnLine: false, appliesTo: ['deal'], showOnStage: ['lost'],
    options: [opt('price', 'Price'), opt('timing', 'Timing'), opt('competitor', 'Went with competitor'), opt('nofit', 'No fit'), opt('ghosted', 'Went quiet')] },
];

export const SCHEMA_VERSION = 3;

/** Field headings, following the structure of the onboarding questionnaire. */
const SECTIONS: Record<string, string> = {
  contactName: 'Contact', contactEmail: 'Contact',
  brandAge: 'Brand', manufacturing: 'Brand', skuCount: 'Brand', launchesPerYear: 'Brand', bestSellers: 'Brand',
  website: 'Website and tech', platform: 'Website and tech', needType: 'Website and tech', websiteManagedBy: 'Website and tech', paymentGateway: 'Website and tech', referenceSites: 'Website and tech',
  monthlySales: 'Sales and revenue', yearlySales: 'Sales and revenue', aov: 'Sales and revenue', roas: 'Sales and revenue',
  adsBefore: 'Advertising', previousAgency: 'Advertising', adPlatforms: 'Advertising', monthlyAdSpend: 'Advertising',
  inhouseMarketing: 'Team', socialManagedBy: 'Team', salesQueriesBy: 'Team',
  marketplaces: 'Distribution and social', mbos: 'Distribution and social', influencers: 'Distribution and social', instagram: 'Distribution and social',
  services: 'Deal', leadSource: 'Deal', region: 'Deal', probability: 'Deal', expectedClose: 'Deal', nextStep: 'Deal', lastContacted: 'Deal', lostReason: 'Deal', dealValue: 'Deal',
};
/** The onboarding questionnaire, each question on the field its answer fills. Editable per field in Settings. */
const QUESTIONS: Record<string, string> = {
  brandAge: 'How long has the brand been established?',
  manufacturing: 'Do you have your own manufacturing?',
  skuCount: 'How many SKUs do you have?',
  launchesPerYear: 'How many collections or products do you launch a year?',
  bestSellers: 'What are your top-performing categories and best sellers?',
  platform: 'Is the website on Shopify or another platform?',
  website: 'What is the website URL?',
  needType: 'Is this a revamp of the current website or a fresh build?',
  websiteManagedBy: 'Who manages the website, internal team or outsourced?',
  paymentGateway: 'Which payment gateway do you use?',
  referenceSites: 'If a revamp: which 2-3 reference websites do you like?',
  monthlySales: 'Monthly D2C website sales for the last 6 months?',
  yearlySales: 'Average monthly, quarterly and yearly sales?',
  aov: 'Current average order value?',
  roas: 'Average ROI over the past 6 months?',
  adsBefore: 'Have you run ads on Meta and Google before?',
  previousAgency: 'Have you worked with a performance marketing freelancer or agency before? Who and for how long?',
  adPlatforms: 'Are you running ad campaigns now? On which platforms?',
  monthlyAdSpend: 'What is the daily and monthly ad spend now, and what was it in the previous 3 months?',
  inhouseMarketing: 'Do you have an in-house marketing team?',
  socialManagedBy: 'Who manages social media?',
  salesQueriesBy: 'Who manages sales queries?',
  marketplaces: 'Are you listed on marketplaces (Nykaa, Myntra, Ajio)?',
  mbos: 'Are you associated with any MBOs?',
  influencers: 'Are you running influencer collaborations?',
  services: 'Which services are you looking for (performance marketing, social media, website development, sales support)?',
  instagram: 'What are your Instagram handle and other social links?',
};
/** Options learned from real calls. Added to defaults and, once, to existing workspaces. */
const EXTRA_OPTIONS: Record<string, Option[]> = {
  segment: [opt('luxury', 'Luxury fashion', '#8A3E86'), opt('jewellery', 'Jewellery', '#B8860B'), opt('designer', 'Designer and couture', '#D9437E')],
  leadSource: [opt('network', 'Existing network')],
  lostReason: [opt('budget', 'Budget or ROI doubts'), opt('inhouse', 'Doing it in-house')],
};
export const defaultFields: FieldDef[] = rawFields.map(f => ({
  ...f, ...(SECTIONS[f.key] ? { section: SECTIONS[f.key] } : {}), ...(QUESTIONS[f.key] ? { question: QUESTIONS[f.key] } : {}),
  ...(EXTRA_OPTIONS[f.key] ? { options: [...(f.options ?? []), ...EXTRA_OPTIONS[f.key].filter(o => !f.options?.some(x => x.value === o.value))] } : {}),
}));

const st = (key: string, label: string, color: string, kind: Stage['kind'] = 'open'): Stage => ({ key, label, color, kind });
export const defaultPipelines: Pipeline[] = [
  { key: 'outbound', label: 'Outbound Sales', entity: 'deal', stages: [
    st('lead', 'Lead', '#A39A8C', 'backlog'), st('contacted', 'Contacted', '#3F56C8'), st('demo', 'Demo booked', '#8A3E86'),
    st('pitched', 'Pitch done', '#8A3E86'), st('propdue', 'Proposal due', '#C98A12'), st('proposal', 'Proposal', '#C98A12'), st('negotiation', 'Negotiation', '#C98A12'), st('won', 'Won', '#1E7656', 'won'), st('lost', 'Lost', '#D9502B', 'lost')] },
  { key: 'partnerships', label: 'Partnerships', entity: 'deal', stages: [
    st('idea', 'Idea', '#A39A8C', 'backlog'), st('intro', 'Intro call', '#3F56C8'), st('terms', 'Terms', '#C98A12'),
    st('live', 'Live', '#1E7656', 'won'), st('dropped', 'Dropped', '#D9502B', 'lost')] },
  { key: 'renewals', label: 'Renewals and Upsell', entity: 'deal', stages: [
    st('upcoming', 'Upcoming', '#A39A8C', 'backlog'), st('outreach', 'Outreach', '#3F56C8'), st('review', 'Review', '#C98A12'),
    st('renewed', 'Renewed', '#1E7656', 'won'), st('churned', 'Churned', '#D9502B', 'lost')] },
  { key: 'actions', label: 'Follow-ups', entity: 'action', stages: [
    st('todo', 'To do', '#A39A8C', 'backlog'), st('doing', 'In progress', '#8A3E86'), st('blocked', 'Blocked', '#D9502B', 'blocked'), st('done', 'Done', '#1E7656', 'won')] },
];

const fieldsFor = (k: EntityKey) => defaultFields.filter(f => f.appliesTo.includes(k)).map(f => f.key);
export const defaultEntities: EntityDef[] = [
  { key: 'deal', label: 'Deal', plural: 'Deals', level: 0, fields: fieldsFor('deal') },
  { key: 'action', label: 'Action', plural: 'Actions', level: 1, fields: fieldsFor('action') },
  { key: 'subaction', label: 'Sub-action', plural: 'Sub-actions', level: 2, fields: fieldsFor('subaction') },
  { key: 'target', label: 'Target', plural: 'Targets', level: 0, fields: fieldsFor('target') },
];
