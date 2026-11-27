import { useUI } from '../../store/ui';
import { DetailPage } from '../../components/detail/Detail';
import { BoardView } from '../../components/views/BoardView';
import { CanvasShell } from '../../components/views/CanvasShell';
import { FlowchartView } from '../../components/views/FlowchartView';
import { IndentView } from '../../components/views/IndentView';
import { ListView } from '../../components/views/ListView';
import { useData } from '../../data/store';
import { useWorkspace } from '../../data/workspaces';

/** Picks the view for the current layout and container. Any view can sit on the canvas; the flowchart always does. */
export function Roadmap() {
  const { layout, container, canvas, detailId } = useUI();
  const exists = useData(s => !!detailId && s.lines.some(l => l.id === detailId && !l.deletedAt));
  if (detailId && exists) return <DetailPage id={detailId} />;
  const ws = useWorkspace();
  const body = layout === 'flowchart' ? <FlowchartView /> : layout === 'indent' ? <IndentView /> : container === 'board' ? <BoardView /> : <ListView />;
  return <><h1 className="sr-only">{ws.name}</h1>{canvas && layout !== 'flowchart' ? <CanvasShell fitKey={layout + container}>{body}</CanvasShell> : body}</>;
}
