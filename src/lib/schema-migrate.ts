import type { AppSchema, Pipeline, Stage } from '../config/schema';

/**
 * Bring an existing workspace's schema up to date with new defaults, ADDITIVELY and once per version:
 * new stages are inserted where the defaults put them, new options are appended, field sections and onboarding questions are filled in where missing.
 * Nothing the user changed is removed, renamed or reordered, and nothing they deleted comes back after the first run.
 */
export function migrateSchema(s: AppSchema, base: AppSchema): AppSchema {
  if ((s.version ?? 1) >= (base.version ?? 1)) return s;

  const pipelines: Pipeline[] = s.pipelines.map(p => {
    const bp = base.pipelines.find(x => x.key === p.key);
    if (!bp) return p;
    const stages: Stage[] = [...p.stages];
    bp.stages.forEach((st, i) => {
      if (stages.some(x => x.key === st.key)) return;
      // go after the nearest earlier default stage the workspace still has
      let at = 0;
      for (let j = i - 1; j >= 0; j--) { const k = stages.findIndex(x => x.key === bp.stages[j].key); if (k >= 0) { at = k + 1; break; } }
      stages.splice(at, 0, st);
    });
    return { ...p, stages };
  });
  for (const bp of base.pipelines) if (!pipelines.some(p => p.key === bp.key)) pipelines.push(bp);

  const fields = s.fields.map(f => {
    const bf = base.fields.find(x => x.key === f.key);
    if (!bf) return f;
    const options = bf.options ? [...(f.options ?? []), ...bf.options.filter(o => !f.options?.some(x => x.value === o.value))] : f.options;
    return { ...f, ...(options ? { options } : {}), ...(f.section === undefined && bf.section ? { section: bf.section } : {}),
      ...(f.question === undefined && bf.question ? { question: bf.question } : {}) };
  });
  return { ...s, pipelines, fields, version: base.version };
}
