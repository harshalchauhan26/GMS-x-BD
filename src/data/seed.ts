import type { ActivityEvent, AppData, Comment, Line, Member } from './types';
import { defaultIntake, defaultRules } from '../lib/intake/rules';

// All placeholder data. No real clients or people.
export const seedMembers: Member[] = [
  { id: 'm1', name: 'Harshal Rao', role: 'owner', initials: 'HR', bg: '#FCEBDD', fg: '#9A5012' },
  { id: 'm2', name: 'Asha Menon', role: 'admin', initials: 'AM', bg: '#DDF1E6', fg: '#1E6B4F' },
  { id: 'm3', name: 'Vikram Shah', role: 'member', initials: 'VS', bg: '#E8EBF8', fg: '#3245A8' },
  { id: 'm4', name: 'Riya Nair', role: 'member', initials: 'RN', bg: '#F3E6F2', fg: '#7A3576' },
];

let n = 0;
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 864e5).toISOString();
const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

function line(p: Partial<Line> & Pick<Line, 'type' | 'title'>): Line {
  n += 1;
  return {
    id: p.id ?? `l${n}`, parentId: null, pipelineKey: null, stageKey: null, order: n, fields: {},
    createdAt: iso(20), updatedAt: iso(2), deletedAt: null, ...p,
  };
}

const lines: Line[] = [];
const add = (l: Partial<Line> & Pick<Line, 'type' | 'title'>) => { const x = line(l); lines.push(x); return x; };

const t1 = add({ id: 't1', type: 'target', title: 'Q1 revenue: 60L closed', fields: { owner: 'm1', segment: 'fashion', due: day(60), summary: 'Closed-won value across all pipelines.', goalMetric: 'value', goalAmount: 6000000 } });
const t2 = add({ id: 't2', type: 'target', title: 'Win 5 new deals', fields: { owner: 'm2', due: day(30), goalMetric: 'count', goalAmount: 5 } });

type D = [string, string, string, string, string, number, number, string, string?];
// title, pipeline, stage, segment, owner, value, probability, priority, target
const deals: D[] = [
  ['Aarav Apparel: performance retainer', 'outbound', 'proposal', 'fashion', 'm1', 480000, 60, 'p1', 't1'],
  ['Kalamkari Co: D2C growth audit', 'outbound', 'demo', 'd2c', 'm2', 150000, 40, 'p2', 't2'],
  ['Northwind Threads: SEO and CRO', 'outbound', 'negotiation', 'fashion', 'm1', 720000, 75, 'p1', 't1'],
  ['Sundar Skincare: Shopify rebuild', 'outbound', 'contacted', 'd2c', 'm3', 260000, 20, 'p3', 't2'],
  ['Brightpath Media: white-label deal', 'outbound', 'lead', 'agencies', 'm4', 90000, 10, 'p4'],
  ['Meridian Group: global paid media', 'outbound', 'won', 'enterprise', 'm1', 1500000, 100, 'p1', 't1'],
  ['Lumen Jewels: loyalty CRM', 'outbound', 'lost', 'fashion', 'm3', 200000, 0, 'p3'],
  ['Pixel & Pine: agency partnership', 'partnerships', 'terms', 'agencies', 'm2', 0, 50, 'p2'],
  ['Orbit Commerce: referral programme', 'partnerships', 'intro', 'agencies', 'm4', 0, 30, 'p3'],
  ['Saffron & Sage: renewal', 'renewals', 'outreach', 'd2c', 'm2', 360000, 80, 'p2', 't1'],
  ['Tidal Wear: upsell to CRM', 'renewals', 'review', 'fashion', 'm3', 120000, 55, 'p3', 't1'],
];
const sources = ['linkedin', 'referral', 'inbound', 'cold', 'event'];
deals.forEach(([title, pipeline, stage, segment, owner, value, prob, pr, target], i) => {
  add({
    type: 'deal', title, pipelineKey: pipeline, stageKey: stage, id: `d${i + 1}`,
    fields: {
      segment, owner, priority: pr, dealValue: value, probability: prob, target,
      expectedClose: day(10 + i * 6), leadSource: sources[i % sources.length],
      contactName: ['Meera K', 'Dev P', 'Anaya S', 'Rohan T'][i % 4], contactEmail: `contact${i + 1}@example.com`,
      website: `https://example${i + 1}.com`, nextStep: 'Send follow-up note', lastContacted: day(-(i % 9) - 1),
      region: ['in', 'us', 'eu', 'me'][i % 4], services: i % 2 ? ['perf', 'cro'] : ['seo'],
      ...(stage === 'lost' ? { lostReason: 'price' } : {}),
    },
    updatedAt: iso(i % 10 === 0 ? 12 : i % 5),
  });
});

type A = [string, string, string, string, string, number, string?];
// deal id, title, stage, owner, priority, due offset, parent action id
const actions: A[] = [
  ['d1', 'Send revised proposal', 'doing', 'm1', 'p1', 2],
  ['d1', 'Book pricing call with finance', 'todo', 'm2', 'p2', 5],
  ['d2', 'Prepare demo environment', 'done', 'm2', 'p2', -1],
  ['d3', 'Legal review of MSA', 'blocked', 'm1', 'p1', 3],
  ['d4', 'Share Shopify case studies', 'todo', 'm3', 'p3', 6],
  ['d8', 'Draft partner terms sheet', 'doing', 'm2', 'p2', 4],
  ['d10', 'Renewal call with Saffron & Sage', 'todo', 'm2', 'p2', 8],
];
actions.forEach(([deal, title, stage, owner, pr, due], i) => {
  add({ type: 'action', title, id: `a${i + 1}`, parentId: deal, pipelineKey: 'actions', stageKey: stage, fields: { owner, priority: pr, due: day(due) } });
});
add({ type: 'subaction', title: 'Confirm discount band with Asha', parentId: 'a1', pipelineKey: 'actions', stageKey: 'done', fields: { owner: 'm1', priority: 'p2' } });
add({ type: 'subaction', title: 'Update pricing table', parentId: 'a1', pipelineKey: 'actions', stageKey: 'doing', fields: { owner: 'm1', priority: 'p2' } });
add({ type: 'subaction', title: 'Get sign-off on clauses', parentId: 'a4', pipelineKey: 'actions', stageKey: 'todo', fields: { owner: 'm1' } });

void t1; void t2;

// A believable history so the Activity and Notifications tabs have something to show.
const activity: ActivityEvent[] = [];
const ev = (daysAgo: number, hour: number, actorId: string, lineId: string, kind: ActivityEvent['kind'], tag?: string, extra: Partial<ActivityEvent> = {}) => {
  const d = new Date(Date.now() - daysAgo * 864e5); d.setHours(hour, 15, 0, 0);
  activity.push({ id: `e${activity.length + 1}`, at: d.toISOString(), actorId, lineId, kind, ...(tag ? { tag } : {}), ...extra });
};
lines.filter(l => l.type === 'deal').forEach((l, i) => ev(20 - (i % 5), 10 + (i % 6), seedMembers[i % 4].id, l.id, 'added'));
ev(9, 11, 'm1', 'd6', 'changed', 'stage Negotiation'); ev(8, 15, 'm1', 'd6', 'changed', 'stage Won');
ev(6, 12, 'm2', 'd2', 'changed', 'stage Demo booked'); ev(5, 14, 'm3', 'd4', 'changed', 'stage Contacted');
ev(5, 16, 'm3', 'a4', 'changed', 'assigned to Harshal Rao', { to: 'm1' });
ev(4, 10, 'm1', 'd3', 'changed', 'stage Negotiation'); ev(3, 11, 'm2', 'a1', 'changed', 'assigned to Harshal Rao', { to: 'm1' });
ev(3, 17, 'm4', 'd7', 'changed', 'stage Lost'); ev(2, 9, 'm2', 'd3', 'comment', undefined, { mentions: ['m1'] });
ev(2, 13, 'm3', 'a4', 'changed', 'stage Blocked'); ev(1, 10, 'm1', 'a3', 'changed', 'stage Done'); ev(1, 12, 'm1', 'a1', 'changed', 'renamed');
ev(0, 9, 'm2', 'a2', 'added');
activity.sort((a, b) => a.at.localeCompare(b.at));
const comments: Comment[] = [{
  id: 'c1', lineId: 'd3', authorId: 'm2', body: 'Pricing approved @Harshal Rao, go ahead with the revised numbers.', mentions: ['m1'],
  createdAt: activity.find(e => e.kind === 'comment')!.at, deletedAt: null,
}];

export const emptyData = (): AppData => ({ lines: [], members: structuredClone(seedMembers), views: [], sections: [], comments: [], attachments: [], activity: [], transcripts: [], rules: defaultRules(), runs: [], intake: defaultIntake() });
export const seedData = (): AppData => structuredClone({ lines, members: seedMembers, views: [], sections: [], comments, attachments: [], activity, transcripts: [], rules: defaultRules(), runs: [], intake: defaultIntake() });
