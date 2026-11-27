import { useData } from '../../data/store';
import type { Line } from '../../data/types';
import { Popover } from '../menus/Popover';
import { Check } from '../shell/Icons';

/** Stage of a line, from its pipeline. Click to move the line to another stage. */
export function StageChip({ line, editable = true }: { line: Line; editable?: boolean }) {
  const pipeline = useData(s => s.schema.pipelines.find(p => p.key === line.pipelineKey));
  const updateLine = useData(s => s.updateLine);
  const stage = pipeline?.stages.find(s => s.key === line.stageKey);
  if (!pipeline || !stage) return null;
  const chip = (
    <span className={'chip stage k-' + stage.kind}><span className="dot" style={{ background: stage.color }} />{stage.label}</span>
  );
  if (!editable) return chip;
  return (
    <Popover trigger={(toggle, open) => <button className="chipbtn" onClick={toggle} aria-expanded={open} aria-label="Stage">{chip}</button>}>
      {close => (
        <>
          <div className="cap">{pipeline.label}</div>
          {pipeline.stages.map(s => (
            <button key={s.key} className="menu-item" onClick={() => { updateLine(line.id, { stageKey: s.key }); close(); }}>
              <span className="dot" style={{ background: s.color }} />{s.label}
              {s.key === stage.key && <span className="right"><Check size={14} /></span>}
            </button>
          ))}
        </>
      )}
    </Popover>
  );
}
