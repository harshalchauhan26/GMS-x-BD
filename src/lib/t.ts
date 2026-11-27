import { defaultLabels, LabelKey } from '../config/schema';
import { useData } from '../data/store';

/** Translate a label key, with {placeholders}. Overrides live in schema.labels (editable from Settings). */
export function useT() {
  const labels = useData(s => s.schema.labels);
  return (k: LabelKey, vars: Record<string, string> = {}) =>
    (labels[k] || defaultLabels[k]).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
}

/** Entity display names from config, e.g. useEntity('deal').plural */
export function useEntity(key: string) {
  return useData(s => s.schema.entities.find(e => e.key === key)) ?? { key, label: key, plural: key, level: 0, fields: [] };
}
