import type { AgentRule, Intake } from '../../data/types';

/**
 * Starter rules. They are plain-language instructions sent to the model with every transcript. Edit them freely on the Rules tab.
 * What the agent may DO is fixed in code (it can add comments and actions, fill fields, propose stage moves and new deals) and
 * every proposal is checked against the schema before anything is applied.
 */
export const defaultRules = (): AgentRule[] => [
  { id: 'rule-summary', starter: true, enabled: true, name: 'Call summary',
    instruction: 'Write a summary of at most five short bullets: who they are, their current setup, their goal, what Growify proposed, and the next steps. Leave out personal or family matters, health, and contact details.' },
  { id: 'rule-fields', starter: true, enabled: true, name: 'Discovery fields',
    instruction: 'Each field comes with the onboarding question it answers. Fill a field only from what the CLIENT said about their own business in answer to that question, even when it was asked in other words. Never use numbers from Growify\'s own pitch or from examples about other clients. Leave a field out when it was not said.' },
  { id: 'rule-commitments', starter: true, enabled: true, name: 'Commitments become actions',
    instruction: 'Create an action for every concrete commitment. A commitment by a Growify team member is owned by that person. A commitment by the client is marked "waiting on client". Count relative deadlines ("next week", "tomorrow") from the call date.' },
  { id: 'rule-stage', starter: true, enabled: true, name: 'Stage',
    instruction: 'Pitch done: after a first pitch or discovery call where no proposal has been promised. Proposal due: when Growify promised to send a proposal, quote or website structure. Proposal: only once it has actually been sent. Lost: only if the client explicitly declines this deal. Propose a stage move only with a clear quote as evidence.' },
  { id: 'rule-probability', starter: true, enabled: true, name: 'Probability',
    instruction: 'Set Probability to 70 when the client decides quickly and asked for a proposal, 40 when they are comparing agencies or the budget is unclear, 20 when they are only exploring, and 0 only when they declined.' },
];

// The onboarding questions live on the fields they fill (FieldDef.question, see config/model.ts), not here.
export const defaultIntake = (): Intake => ({
  autoRun: true, lastSync: null, createDeals: 'review',
  team: ['Rishab Mehra', 'Nidhi Basan', 'Growify Sales'],
});
