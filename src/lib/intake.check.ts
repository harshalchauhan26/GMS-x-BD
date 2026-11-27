// Run: npx tsx src/lib/intake.check.ts
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const { parseTranscriptFile, parseUpload } = await import('./intake/parse');
const { fromFireflies, fetchFireflies, firefliesStatus } = await import('./intake/fireflies');
const { brandFromTitle, matchDeal, toOps, scrub, coerce, buildInput, fillableFields, speakerOf, isOurSide, notAPerson } = await import('./intake/agent');
const { ingest, rerun, undoRun, resolvePending, resolveAll, processTranscript, INTAKE_OFFLINE } = await import('./intake/process');
const { useUI } = await import('../store/ui');
const { useData } = await import('../data/store');
const { seedData } = await import('../data/seed');

// ---- upload parsing
const vtt = parseTranscriptFile('sundar_call.vtt', 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\n<v Rohan T>Pricing looks fine.</v>\n\n2\n00:00:05.000 --> 00:00:08.000\n<v Harshal>I will send the proposal.</v>');
assert.equal(vtt.title, 'sundar call'); assert.deepEqual(vtt.participants, ['Rohan T', 'Harshal']);
assert.equal(parseTranscriptFile('a.srt', '1\n00:00:01,000 --> 00:00:02,000\nAnaya S: Hello there everyone.').text, 'Anaya S: Hello there everyone.');
const js = parseTranscriptFile('c.json', JSON.stringify({ title: 'Kickoff', date: '2026-11-20', sentences: [{ speaker_name: 'Meera K', text: 'Hi' }] }));
assert.equal(js.title, 'Kickoff'); assert.equal(js.text, 'Meera K: Hi');
assert.throws(() => parseTranscriptFile('x.json', '{nope'), /could not be read/);
assert.throws(() => parseTranscriptFile('x.txt', '   '), /no text/);

// ---- Otter-style export (what a PDF export extracts to): headers, wrapped lines, page furniture, several calls
const otter = [
  'Transcribed by - 1 - https://otter.ai', 'Growify Pitches', 'BD Discussion_ Talwarsons x Growify', 'Tue, May 27, 2025 4:02PM • 1:26:02',
  'SUMMARY KEYWORDS', 'E-commerce growth, luxury brands,', 'SPEAKERS', 'Speaker 1, Speaker 3, Speaker 2, Rishab Mehra',
  'Speaker 1 02:07', 'Hi everyone. Hi, good afternoon.', 'Rishab Mehra 02:19', 'Okay, so I believe. So I shared some', 'references of the website with you.',
  '- 1 -', 'Transcribed by https://otter.ai', 'Transcribed by - 2 - https://otter.ai', '08:24', 'Okay, understood, okay.', 'Speaker 3 08:28', 'Secondly, I have seen a lot of websites.',
  'BD_ Shehla Khan x Growify Digital', 'Tue, Jun 17, 2025 4:26PM • 53:42', 'SUMMARY KEYWORDS', 'Abandoned carts, SEO', 'SPEAKERS', 'Rishab Mehra, Nidhi Basan, Speaker 1',
  'Nidhi Basan 11:33', 'Great. So Shehla, my co founder is joining.', 'Speaker 1 11:25', 'I am good. How are you?',
].join('\n');
const calls3 = parseUpload('transcripts.pdf', otter);
assert.equal(calls3.length, 2);
assert.deepEqual(calls3.map(c => c.title), ['BD Discussion_ Talwarsons x Growify', 'BD_ Shehla Khan x Growify Digital']);
const dt = new Date(calls3[0].date!); assert.deepEqual([dt.getFullYear(), dt.getMonth(), dt.getDate()], [2025, 4, 27]);
assert.ok(calls3[0].participants.includes('Rishab Mehra') && !calls3[0].participants.some(n => /^Speaker \d$/.test(n)));
assert.ok(calls3[0].text.includes('Rishab Mehra: Okay, so I believe. So I shared some references of the website with you.'));   // wrapped lines rejoined
assert.ok(calls3[0].text.includes('Unknown: Okay, understood, okay.'));
assert.ok(!/otter\.ai|- 1 -|SUMMARY KEYWORDS|luxury brands/.test(calls3[0].text));                                              // page furniture and keyword block gone
assert.deepEqual(calls3[1].participants.sort(), ['Nidhi Basan', 'Rishab Mehra']);
assert.ok(!calls3[0].text.includes('Shehla'));                                                                                   // calls do not bleed into each other
assert.equal(parseUpload('call.txt', otter).length, 2);                                                                         // same layout as a .txt export
assert.equal(parseUpload('plain.txt', 'Rohan T: hello there\nHarshal: hi Rohan').length, 1);                                    // normal text is untouched
assert.equal(parseUpload('plain.txt', 'Rohan T: hello there\nHarshal: hi Rohan')[0].participants.length, 2);
assert.equal(parseUpload('nodate.pdf', 'Rohan T 00:01\nHello there.\nHarshal 00:09\nHi Rohan.').length, 1);                     // a PDF without a date line still works
assert.equal(parseUpload('nodate.pdf', 'Just some pasted notes about a call.')[0].text, 'Just some pasted notes about a call.');
const { fingerprint } = await import('./intake/parse');
assert.equal(fingerprint('abc'), fingerprint('abc')); assert.notEqual(fingerprint('abc'), fingerprint('abd'));

// ---- Fireflies shape + client (fake fetch)
const raw = { id: 'ff1', title: 'Sundar sync', date: 1763900000000, participants: ['a@b.com'], sentences: [{ speaker_name: 'Rohan T', text: 'Hello.' }], summary: { overview: 'They want pricing.', action_items: ['Send quote'] } };
const t0 = fromFireflies(raw);
assert.equal(t0.externalId, 'ff1'); assert.equal(t0.text, 'Rohan T: Hello.'); assert.match(t0.summary!, /They want pricing\.\n\nSend quote/);
const calls: string[] = [];
const fake = (async (url: string) => {
  calls.push(String(url)); const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b });
  if (String(url).includes('/status')) return ok({ configured: true });
  if (String(url).includes('/transcripts?')) return ok({ transcripts: [{ id: 'ff1' }, { id: 'ff2' }] });
  return ok({ transcript: { ...raw, id: String(url).split('/').pop() } });
}) as unknown as typeof fetch;
assert.deepEqual(await firefliesStatus(fake), { reachable: true, configured: true });
assert.deepEqual((await fetchFireflies(new Set(['ff1']), 20, fake)).map(g => g.externalId), ['ff2']);
assert.equal(calls.filter(c => c.includes('/transcripts/')).length, 1);
assert.deepEqual(await firefliesStatus((async () => { throw new Error('refused'); }) as unknown as typeof fetch), { reachable: false, configured: false });

// ---- brand from the title, and finding the deal
assert.equal(brandFromTitle('BD Discussion_ Talwarsons x Growify'), 'Talwarsons');
assert.equal(brandFromTitle('BD_ Shehla Khan x Growify Digital'), 'Shehla Khan');
assert.equal(brandFromTitle('BD _ Plutch Designs x Growify'), 'Plutch Designs');
assert.equal(brandFromTitle('Growify x Meridian Group'), 'Meridian Group');
assert.equal(brandFromTitle('Weekly team sync'), null);
// the call type is not part of the name, and a "/person" tail is dropped (real titles from Fireflies)
for (const [title, brand] of [['Access Call - JJ Valaya x Growify', 'JJ Valaya'], ['Audit call - Saffron House x Growify', 'Saffron House'],
  ['Onboarding call: Mukti and Kavith Casa/Kavith Sainaani x Growify', 'Mukti and Kavith Casa'], ['Onboarding: Shop Selective x Growify', 'Shop Selective'],
  ['BD - Branding: Safaa World x Growify', 'Safaa World'], ['Meeting: Flow Automate x Growify', 'Flow Automate'], ['Meeting - Basil Leaf x Growify', 'Basil Leaf'],
  ['BD Discussion- Rastogi Bespoke x Growify', 'Rastogi Bespoke'], ['BD Discussion - Tatwamm x Growify', 'Tatwamm'], ['BD - Growify x Coral', 'Coral'], ['Meeting Point Cafe x Growify', 'Meeting Point Cafe']] as const)
  assert.equal(brandFromTitle(title), brand, title);

await useData.getState().init();
const d = () => useData.getState();
const ctx = () => ({ lines: d().lines, schema: d().schema, members: d().members, rules: d().rules, intake: d().intake });
const call = (title: string, text = 'x', participants: string[] = []) => ({ title, text, participants });
assert.equal(matchDeal(call('BD x Sundar Skincare x Growify'), ctx()).line!.id, 'd4');
assert.equal(matchDeal(call('BD _ Sundar Skincre x Growify'), ctx()).line!.id, 'd4');                   // a spelling slip still matches
assert.equal(matchDeal(call('Call', 'mail from contact1@example.com'), ctx()).line!.id, 'd1');
assert.equal(matchDeal(call('BD _ Talwarsons x Growify', 'nothing here'), ctx()).line, null);
// a new brand's call that merely mentions an existing deal's email in its text is not that deal's call
assert.equal(matchDeal(call('BD _ Talwarsons x Growify', 'cc contact1@example.com'), ctx()).line, null);
// a long real call mentions everyday words that also appear in deal names; that alone must not match or block
const chatty = call('BD Discussion_ Talwarsons x Growify', 'social media, e commerce, bridal wear, pixel strong, referral, partnership, renewal, upsell, apparel, skincare');
assert.equal(matchDeal(chatty, ctx()).line, null); assert.equal(matchDeal(chatty, ctx()).ambiguous, undefined);
const dupe = d().addLine({ type: 'deal', title: 'Sundar Skincare: second store', pipelineKey: 'outbound', stageKey: 'lead' });
assert.equal(matchDeal(call('BD _ Sundar Skincare x Growify'), ctx()).line, null);                      // two equal matches: never guess
assert.equal(matchDeal(call('BD _ Sundar Skincare x Growify'), ctx()).ambiguous!.length, 2);
d().removeLine(dupe.id);

// ---- cleaning
assert.equal(scrub('Reach me at asha@x.com or +91 98765 43210. Ok.'), 'Reach me at [email removed] or [number removed].\nOk.');
assert.equal(scrub('Good call. My nephew passed away last week. Next step is a quote.'), 'Good call.\nNext step is a quote.');
assert.equal(scrub('Sales were 1200 and 3000 in March.'), 'Sales were 1200 and 3000 in March.');          // short number runs are kept
const f = (k: string) => d().schema.fields.find(x => x.key === k)!;
assert.equal(coerce(f('platform'), 'Shopify'), 'shopify'); assert.equal(coerce(f('platform'), 'Wix'), undefined);
assert.equal(coerce(f('monthlySales'), '5,00,000'), 500000); assert.equal(coerce(f('monthlySales'), -5), undefined); assert.equal(coerce(f('monthlySales'), 'lots'), undefined);
assert.equal(coerce(f('probability'), 140), 100);
assert.deepEqual(coerce(f('adPlatforms'), ['Meta', 'google', 'TikTok']), ['meta', 'google']);
assert.equal(coerce(f('expectedClose'), '2026-13-45'), undefined); assert.equal(coerce(f('expectedClose'), '2026-12-05'), '2026-12-05');
assert.equal(coerce(f('website'), 'example.com/shop'), 'https://example.com/shop'); assert.equal(coerce(f('website'), 'not a url'), undefined);
assert.ok(!fillableFields(d().schema).some(x => ['owner', 'summary', 'target', 'progress'].includes(x.key)));

// ---- what goes to the model
const sundar = { id: 't', source: 'upload' as const, title: 'BD _ Sundar Skincare x Growify', date: new Date('2026-11-24T10:00:00').toISOString(), participants: ['Rohan T', 'Harshal'], status: 'new' as const, createdAt: '',
  text: 'Rohan T: We love the Shopify rebuild idea. Our website is on WordPress and sales are about 5 lakhs a month.\nHarshal Rao: I will send the proposal by Friday.\nRohan T: I will share the 16 reference sites by tomorrow. Also my nephew passed away so I am slow this week.' };
const input = buildInput(sundar, d().lines.find(l => l.id === 'd4')!, ctx());
assert.equal(input.deal!.stage.key, 'contacted'); assert.equal(input.callDate, '2026-11-24');
assert.ok(input.pipelineStages.some(s => s.key === 'propdue')); assert.deepEqual(input.team, ['Rishab Nair', 'Nidhi Basan', 'Growify Sales'].length ? d().intake.team : []);
assert.ok(input.rules.length >= 5);
// every onboarding question rides on the field it fills: all 25 of the questionnaire, plus "revamp or fresh"
assert.equal(input.fields.filter(x => x.question).length, 27);
assert.equal(input.fields.find(x => x.key === 'manufacturing')!.question, 'Do you have your own manufacturing?');
assert.ok(!input.fields.some(x => x.key === 'owner'));

// ---- the model's answer is validated: a made-up answer with good and bad entries
const answer = {
  relevant: true, brand: 'Sundar Skincare', summary: 'Rebuilding from WordPress. Email asha@x.com.\nTheir nephew passed away so the founder is slow.',
  fields: [
    { key: 'platform', value: 'WordPress', evidence: 'Our website is on WordPress' },
    { key: 'monthlySales', value: 500000, evidence: 'sales are about 5 lakhs a month' },
    { key: 'monthlySales', value: 'lots', evidence: 'sales are about 5 lakhs a month' },
    { key: 'madeUpField', value: 1, evidence: 'x' },
    { key: 'previousAgency', value: 'Acme Agency', evidence: 'something the transcript never said' },
    { key: 'contactName', value: 'Rohan T', evidence: 'Rohan T: We love the Shopify rebuild' },
  ],
  actions: [
    { title: 'send the proposal', who: 'growify', person: 'Harshal Rao', due: '2026-11-27', evidence: 'I will send the proposal by Friday.' },
    { title: 'Share 16 reference sites', who: 'client', person: 'Rohan T', due: '2026-11-25', evidence: 'I will share the 16 reference sites by tomorrow' },
    { title: 'Email asha@x.com the deck', who: 'growify', person: 'Asha', evidence: 'x'.repeat(20) },
    { title: 'Console the family after the loss, funeral on Monday', who: 'growify', evidence: 'x' },
    { title: 'Not a date', who: 'growify', due: 'soon', evidence: 'I will send the proposal by Friday.' },
  ],
  stage: { key: 'propdue', evidence: 'I will send the proposal by Friday.' },
  unanswered: [], risks: ['Comparing agencies', 'Call asha@x.com'],                  // the model's own "unanswered" is ignored
};
const deal4 = d().lines.find(l => l.id === 'd4')!;
d().setField('d4', 'contactName', 'Someone Else');               // so the contact is an overwrite
const r = toOps(answer, sundar, d().lines.find(l => l.id === 'd4')!, 'Sundar Skincare', ctx());
const kinds = (xs: { kind: string }[]) => xs.map(x => x.kind);
const comment = r.ops.find(o => o.kind === 'addComment') as any;
assert.ok(comment.body.includes('Rebuilding from WordPress') && !comment.body.includes('asha@x.com') && !comment.body.includes('nephew'));
const auto = r.ops.filter(o => o.kind === 'setField') as any[];
assert.deepEqual(auto.map(o => o.key).sort(), ['monthlySales', 'platform']);                   // valid, quoted, empty fields go straight in
assert.equal(auto.find(o => o.key === 'platform').value, 'wordpress');
const held = r.pending.map(p => ({ k: p.op.kind, key: (p.op as any).key, why: p.reason }));
assert.ok(held.some(h => h.k === 'setField' && h.key === 'previousAgency' && /quote could not be found/.test(h.why)));    // invented quote: held, not applied
assert.ok(held.some(h => h.k === 'setField' && h.key === 'contactName' && /already there/.test(h.why)));          // overwrite: held
assert.ok(held.some(h => h.k === 'setStage' && /reviewed/.test(h.why)));                                         // stage: always held
assert.ok(!r.ops.concat(r.pending.map(p => p.op)).some(o => (o as any).key === 'madeUpField'));
const acts = r.ops.filter(o => o.kind === 'addAction') as any[];
assert.deepEqual(acts.map(a => a.title).sort(), ['Not a date', 'Send the proposal', 'Share 16 reference sites']);       // quoted, clean actions go straight in
assert.ok(r.pending.some(p => (p.op as any).title === 'Email [email removed] the deck'));                              // the unquotable one is held, with the address scrubbed
const byTitle = (t: string) => acts.find(a => a.title === t) ?? r.pending.map(p => p.op as any).find(o => o.title === t);
assert.ok(byTitle('Send the proposal')); assert.equal(byTitle('Send the proposal').ownerId, 'm1'); assert.equal(byTitle('Send the proposal').due, '2026-11-27');
assert.equal(byTitle('Share 16 reference sites').waitingOn, 'client'); assert.equal(byTitle('Share 16 reference sites').ownerId, undefined);
assert.ok(!acts.some(a => /funeral|Console/.test(a.title)));                                                      // personal matter dropped
assert.ok(!byTitle('Not a date').due);                                                                          // bad date dropped, action kept
// still to ask = question-fields empty after this call: platform and sales were answered (even the one held for review counts)
const un = r.insights!.unanswered;
assert.ok(un.includes('Do you have your own manufacturing?') && !un.includes('Is the website on Shopify or another platform?') && !un.includes('Monthly D2C website sales for the last 6 months?'));
assert.ok(!un.includes('Have you worked with a performance marketing freelancer or agency before? Who and for how long?'));
assert.deepEqual(r.insights!.risks, ['Comparing agencies', 'Call [email removed]']);
void deal4;
// not a sales call
assert.deepEqual(toOps({ relevant: false }, sundar, d().lines.find(l => l.id === 'd4')!, null, ctx()).ops, []);
// junk from the model changes nothing and does not throw
assert.deepEqual(toOps('nonsense', sundar, d().lines.find(l => l.id === 'd4')!, null, ctx()).ops, []);
assert.deepEqual(toOps(null, sundar, null, 'Acme', { ...ctx(), intake: { ...d().intake, createDeals: 'off' } }).ops, []);
// unknown brand: review / auto / off
const talwar = { ...sundar, title: 'BD Discussion_ Talwarsons x Growify' };
const rev = toOps({ relevant: true, summary: 'Jeweller wants a Shopify site.', fields: [{ key: 'platform', value: 'wordpress', evidence: 'Our website is on WordPress' }], actions: [{ title: 'Send site structure', who: 'growify', evidence: 'I will send the proposal by Friday.' }], stage: { key: 'propdue', evidence: 'proposal' } }, talwar, null, 'Talwarsons', ctx());
assert.equal(rev.ops.length, 0); assert.equal(rev.pending.length, 1);
const cd = rev.pending[0].op as any;
assert.equal(cd.kind, 'createDeal'); assert.equal(cd.title, 'Talwarsons'); assert.equal(cd.stageKey, 'propdue'); assert.equal(cd.fields.platform, 'wordpress'); assert.equal(cd.actions.length, 1);
assert.equal(toOps({ relevant: true, summary: 's' }, talwar, null, 'Talwarsons', { ...ctx(), intake: { ...d().intake, createDeals: 'auto' } }).ops[0].kind, 'createDeal');
// a new deal: answered questions are the fields the call filled; free-text and yes/no answers land in their own fields
const fresh = toOps({ relevant: true, fields: [{ key: 'manufacturing', value: 'Own manufacturing' }, { key: 'paymentGateway', value: 'Razorpay' }, { key: 'skuCount', value: '1,200' }] }, talwar, null, 'Talwarsons', ctx());
assert.deepEqual((fresh.pending[0].op as any).fields, { manufacturing: 'own', paymentGateway: 'Razorpay', skuCount: 1200 });
assert.equal(fresh.insights!.unanswered.length, 27 - 3); assert.ok(!fresh.insights!.unanswered.includes('Which payment gateway do you use?'));
// ---- edge cases from the real calls
// 1. attribution: a figure a Growify person said (another brand's AOV) is held back on a new deal, and held for review on an existing one
const plutchCall = { ...sundar, title: 'BD _ Plutch Designs x Growify', text: [
  'Speaker 3: Now it is around 50 lakhs, because we have been hit by Facebook.',
  'Rishab Mehra: we built Gaurav Gupta\'s website. Their AOV is 80,000 82,000 84,000.',
  'Speaker 3: we have to achieve 60 lakhs of sale every month.',
].join('\n') };
const attr = toOps({ relevant: true, contact: 'Designs Pluch', fields: [
  { key: 'monthlySales', value: 5000000, evidence: 'Now it is around 50 lakhs, because we have been hit by Facebook' },
  { key: 'aov', value: 82000, evidence: 'Their AOV is 80,000 82,000 84,000' },
] }, plutchCall, null, 'Plutch Designs', ctx());
const cdA = attr.pending[0].op as any;
assert.equal(cdA.fields.monthlySales, 5000000);                                           // the client's own current figure goes in
assert.equal(cdA.fields.aov, undefined);                                                  // Growify's example about another brand does not
assert.deepEqual(cdA.heldBack.map((h: any) => [h.key, h.by]), [['aov', 'Rishab Mehra']]);  // ...it is shown to the approver instead
assert.equal(cdA.fields.contactName, undefined);                                          // "Designs Pluch" is the brand's Zoom account, not a person
assert.ok(attr.insights!.unanswered.includes('Current average order value?'));          // a held-back value does not count as answered
const onDeal = toOps({ relevant: true, fields: [{ key: 'aov', value: 82000, evidence: 'Their AOV is 80,000 82,000 84,000' }] }, plutchCall, d().lines.find(l => l.id === 'd4')!, null, ctx());
assert.match(onDeal.pending.find(p => (p.op as any).key === 'aov')!.reason, /Said by Rishab Mehra/);
assert.ok(!onDeal.ops.some(o => (o as any).key === 'aov'));
// 1b. no false holds: a bare name as "evidence" places nobody; a phrase the client ALSO said is the client's
const both = { ...sundar, title: 'BD_ Shehla Khan x Growify Digital', text: 'Rishab Mehra: so Shehla Khan, you sell custom dresses?\nSpeaker 2: Shehla Khan here, yes we sell custom dresses and dupattas.\nRishab Mehra: custom dresses and dupattas, got it.' };
const nh = toOps({ relevant: true, fields: [{ key: 'segment', value: 'fashion', evidence: 'Shehla Khan' }, { key: 'bestSellers', value: 'custom dresses and dupattas', evidence: 'custom dresses and dupattas' }] }, both, null, 'Shehla Khan', ctx());
assert.equal((nh.pending[0].op as any).fields.segment, 'fashion'); assert.equal((nh.pending[0].op as any).fields.bestSellers, 'custom dresses and dupattas');
assert.equal((nh.pending[0].op as any).heldBack, undefined);
// 2. contact names: labels, devices, accounts, the brand and our own people are not contacts; a real name is
for (const n of ['Speaker 3', 'Unknown', 'Growify Sales (Zoom)', 'iPhone', 'Plutch', 'Designs Pluch', 'Rishab Mehra', 'Rishab'])
  assert.ok(notAPerson(n, 'Plutch Designs', d().intake.team), n);
for (const n of ['Japreet', 'Shehla Khan', 'Vikram']) assert.ok(!notAPerson(n, 'Plutch Designs', d().intake.team), n);
// 3. who said a quote
assert.equal(speakerOf(plutchCall.text, 'achieve 60 lakhs of sale'), 'Speaker 3');
assert.equal(speakerOf(plutchCall.text, 'something never said at all'), null);
assert.ok(isOurSide('Growify Sales (Zoom)', []) && isOurSide('Rishab', ['Rishab Mehra']) && !isOurSide('Speaker 3', ['Rishab Mehra']));
// the model's "contact" becomes the contact name, but never one of our own team
assert.equal((toOps({ relevant: true, contact: 'Asha Rao' }, talwar, null, 'Talwarsons', ctx()).pending[0].op as any).fields.contactName, 'Asha Rao');
assert.equal((toOps({ relevant: true, contact: 'Rishab Mehra' }, talwar, null, 'Talwarsons', ctx()).pending[0].op as any).fields.contactName, undefined);
assert.match(toOps({ relevant: true }, talwar, null, null, ctx()).note!, /does not name the brand/);

// ---- full runs with a stand-in model
const model = (out: unknown) => async () => out;
const t1call = { source: 'upload' as const, title: 'BD _ Sundar Skincare x Growify', date: sundar.date, participants: ['Rohan T'], text: sundar.text };
const [t1] = await ingest([t1call], model(answer));
let run = d().runs.find(x => x.transcriptId === t1.id)!;
assert.equal(run.status, 'applied'); assert.equal(run.lineId, 'd4');
assert.equal(d().lines.find(l => l.id === 'd4')!.stageKey, 'contacted');                                         // stage NOT moved without approval
assert.equal(d().lines.find(l => l.id === 'd4')!.fields.platform, 'wordpress');
assert.ok(d().lines.some(l => l.parentId === 'd4' && l.title === 'Send the proposal' && l.fields.due === '2026-11-27' && l.fields.owner === 'm1'));
assert.ok(d().lines.some(l => l.parentId === 'd4' && l.title === 'Share 16 reference sites' && l.fields.waitingOn === 'client'));
assert.ok(d().activity.some(e => e.via === 'agent' && e.lineId === 'd4'));
// approve the stage move
const stageIdx = run.pending!.findIndex(p => p.op.kind === 'setStage');
resolvePending(run.id, stageIdx, true);
assert.equal(d().lines.find(l => l.id === 'd4')!.stageKey, 'propdue');
run = d().runs.find(x => x.id === run.id)!;
assert.equal(run.pending![stageIdx].state, 'approved'); assert.ok(run.changes.some(c => c.op.kind === 'setStage'));
// reject the overwrite
const ci = run.pending!.findIndex(p => (p.op as any).key === 'contactName');
resolvePending(run.id, ci, false);
assert.equal(d().lines.find(l => l.id === 'd4')!.fields.contactName, 'Someone Else');
resolvePending(run.id, ci, true);                                                                              // already resolved: no effect
assert.equal(d().lines.find(l => l.id === 'd4')!.fields.contactName, 'Someone Else');
// undo takes back everything, including the approved stage move
undoRun(run.id);
assert.equal(d().lines.find(l => l.id === 'd4')!.stageKey, 'contacted');
assert.equal(d().lines.find(l => l.id === 'd4')!.fields.platform ?? null, null);
assert.ok(!d().lines.some(l => l.parentId === 'd4' && !l.deletedAt && l.type === 'action' && l.title === 'Send the proposal'));
// re-reading does not double up
await rerun(t1.id, model(answer)); await rerun(t1.id, model(answer));
assert.equal(d().lines.filter(l => l.parentId === 'd4' && !l.deletedAt && l.title === 'Send the proposal').length, 1);
assert.equal(d().comments.filter(c => c.lineId === 'd4' && !c.deletedAt && c.body.startsWith('Agent:')).length, 1);

// a keyword like "cancel" can no longer mark a deal lost: only the model can propose it, and a person approves it
const [t2] = await ingest([{ source: 'fireflies', externalId: 'ff9', title: 'BD _ Brightpath Media x Growify', date: new Date().toISOString(), participants: [], text: 'Net sale, I cancel sale, net sale, many at what. We would love to cancel nothing.' }], model({ relevant: true, summary: '', fields: [], actions: [], stage: null }));
assert.equal(d().lines.find(l => l.id === 'd5')!.stageKey, 'lead');
assert.ok(d().runs.find(x => x.transcriptId === t2.id)!.changes.length === 0);
// and when the model does say lost, it is held
const [t2b] = await ingest([{ source: 'upload', title: 'BD _ Brightpath Media x Growify', date: new Date().toISOString(), participants: [], text: 'Riya Nair: We are not interested, thanks.' }],
  model({ relevant: true, summary: '', fields: [], actions: [], stage: { key: 'lost', evidence: 'We are not interested, thanks.' } }));
const rl = d().runs.find(x => x.transcriptId === t2b.id)!;
assert.equal(d().lines.find(l => l.id === 'd5')!.stageKey, 'lead'); assert.match(rl.pending![0].reason, /Lost/);

// unknown brand: proposal, approve creates the deal with its summary and actions, undo removes it
const [t3] = await ingest([{ source: 'fireflies', externalId: 'ff10', title: 'BD Discussion_ Talwarsons x Growify', date: new Date('2025-05-27').toISOString(), participants: [], text: 'Rishab Mehra: I will send the site structure next week.\nSpeaker 3: our website is on WordPress.' }],
  model({ relevant: true, summary: 'Jeweller moving to Shopify.', fields: [{ key: 'platform', value: 'wordpress', evidence: 'our website is on WordPress' }], actions: [{ title: 'Send the site structure', who: 'growify', person: 'Rishab', due: '2025-06-03', evidence: 'I will send the site structure next week.' }], stage: null }));
const r3 = d().runs.find(x => x.transcriptId === t3.id)!;
assert.equal(d().lines.some(l => l.title === 'Talwarsons'), false); assert.equal(r3.pending!.length, 1);
resolvePending(r3.id, 0, true);
const nd = d().lines.find(l => l.title === 'Talwarsons')!;
assert.equal(nd.type, 'deal'); assert.equal(nd.fields.platform, 'wordpress'); assert.equal(d().runs.find(x => x.id === r3.id)!.lineId, nd.id);
assert.ok(d().lines.some(l => l.parentId === nd.id && l.title === 'Send the site structure'));
assert.ok(d().comments.some(c => c.lineId === nd.id && c.body.includes('Jeweller moving to Shopify')));
undoRun(r3.id);
assert.ok(d().lines.find(l => l.id === nd.id)!.deletedAt);
// approve all: two calls both propose the same new client; one click makes it once and leaves the twin for a person
const novaAns = model({ relevant: true, summary: 'Tea brand.', fields: [], actions: [], stage: null });
const [n1, n2] = [(await ingest([{ source: 'upload', externalId: 'file:n1', title: 'BD _ Nova Leaf x Growify', date: '2025-07-01', participants: [], text: 'Asha: we sell tea.' }], novaAns))[0],
  (await ingest([{ source: 'upload', externalId: 'file:n2', title: 'BD _ Nova Leaf x Growify', date: '2025-07-08', participants: [], text: 'Asha: follow up.' }], novaAns))[0]];
const nRuns = d().runs.filter(r => r.transcriptId === n1.id || r.transcriptId === n2.id).map(r => r.id);
assert.deepEqual(resolveAll(nRuns, true), { done: 1, left: 1 });
assert.equal(d().lines.filter(l => l.type === 'deal' && !l.deletedAt && l.title === 'Nova Leaf').length, 1);
assert.deepEqual(resolveAll(nRuns, false), { done: 1, left: 0 });                              // reject all clears what is left
assert.ok(d().runs.filter(r => nRuns.includes(r.id)).every(r => r.pending!.every(p => p.state !== 'pending')));
// the same Fireflies call is never imported twice
assert.equal(d().addTranscripts([{ source: 'fireflies', externalId: 'ff10', title: 'dupe', date: '', participants: [], text: 'x' }]).length, 0);
// a model failure is shown on the transcript, nothing is applied, and "read again" works once it is fixed
const [t4] = await ingest([{ source: 'upload', title: 'BD _ Sundar Skincare x Growify', date: new Date().toISOString(), participants: [], text: 'hello' }], async () => { throw new Error('GROQ_API_KEY is not set on the intake server.'); });
assert.equal(d().transcripts.find(t => t.id === t4.id)!.status, 'error'); assert.match(d().transcripts.find(t => t.id === t4.id)!.error!, /GROQ_API_KEY/);
await rerun(t4.id, model({ relevant: false })); assert.equal(d().transcripts.find(t => t.id === t4.id)!.status, 'done');
// auto-run off: transcript waits
d().setIntake({ autoRun: false });
const [t5] = await ingest([{ source: 'upload', title: 't5', date: new Date().toISOString(), participants: [], text: 'x' }], model({}));
assert.equal(d().transcripts.find(t => t.id === t5.id)!.status, 'new');
// the tab was closed mid-read: on the next load the call is waiting again (not stuck on "Reading…" with no button)
d().updateTranscript(t5.id, { status: 'processing' });
await d().init(d().workspaceId);
assert.equal(d().transcripts.find(t => t.id === t5.id)!.status, 'new');
// "Remove sample data": every placeholder line, its children and comments go; real deals (and their actions) stay
const seedIds = new Set(seedData().lines.map(l => l.id));
const real = d().addLine({ type: 'deal', title: 'Real client', pipelineKey: 'outbound', stageKey: 'lead', fields: {} });
const realAct = d().addLine({ type: 'action', title: 'Send proposal', parentId: real.id, pipelineKey: 'actions', stageKey: 'todo', fields: {} });
const underSample = d().addLine({ type: 'action', title: 'added under a sample deal', parentId: [...seedIds].find(id => d().lines.some(l => l.id === id && l.type === 'deal'))!, pipelineKey: 'actions', stageKey: 'todo', fields: {} });
assert.ok(d().removeSampleData() > 0);
assert.ok(!d().lines.some(l => seedIds.has(l.id)));
assert.ok(d().lines.some(l => l.id === real.id) && d().lines.some(l => l.id === realAct.id));
assert.ok(!d().lines.some(l => l.id === underSample.id));                                   // it went with its sample parent
assert.ok(!d().comments.some(c => seedData().comments.some(s => s.id === c.id)));
assert.equal(d().removeSampleData(), 0);                                                    // nothing left to remove
// ---- the hosted site cannot reach the intake server (it answers /api with the app's page): reading changes nothing
{
  const realFetch = globalThis.fetch;
  (globalThis as any).fetch = async () => new Response('<!doctype html><title>app</title>', { status: 200, headers: { 'content-type': 'text/html' } });
  const tx = d().transcripts.find(x => x.status === 'done' && d().runs.some(r => r.transcriptId === x.id && r.status === 'applied'))!;
  const before = JSON.stringify({ runs: d().runs, lines: d().lines, transcripts: d().transcripts });
  await rerun(tx.id);                                                   // would first undo the last read: must not
  await processTranscript(d().transcripts.find(x => x.status === 'new')?.id ?? tx.id);
  assert.equal(JSON.stringify({ runs: d().runs, lines: d().lines, transcripts: d().transcripts }), before);
  assert.equal(useUI.getState().notice, INTAKE_OFFLINE);
  (globalThis as any).fetch = realFetch;
}
console.log('intake OK');
