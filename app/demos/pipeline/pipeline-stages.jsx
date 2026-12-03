import { PUBLISH_STEPS } from './pipeline-data';
import styles from './pipeline-stages.module.css';

// The LangGraph run behind the phone, node by node (graph.py -> build_graph). preflight and
// publication_options are checks between these stages and are left out to keep the row
// short; revision is drawn as the route back from Approval.
const STAGES = [
  { id: 'scout', label: 'Scout' },
  { id: 'strategy', label: 'Strategy' },
  { id: 'render', label: 'Render' },
  { id: 'trend_intelligence', label: 'Trends' },
  { id: 'optimize', label: 'Optimize' },
  { id: 'approval', label: 'Approval' },
  { id: 'publish', label: 'Publish' },
];

const labelOf = id => STAGES.find(stage => stage.id === id)?.label ?? id;

// Where the run stands for each phase of the phone's review
function stateOf(stage, { phase, reason }) {
  const before = STAGES.findIndex(item => item.id === 'approval');
  const index = STAGES.findIndex(item => item.id === stage.id);
  if (index < before) {
    if (phase === 'rejected' && reason?.route === stage.id) return 'back';
    return 'done';
  }
  if (stage.id === 'approval') {
    if (phase === 'review' || phase === 'why') return 'waiting';
    if (phase === 'rejected') return 'rejected';
    return 'done';
  }
  // publish
  if (phase === 'publishing') return 'active';
  if (phase === 'published') return 'done';
  if (phase === 'rejected') return 'blocked';
  return 'todo';
}

function statusLine({ phase, step, reason }) {
  switch (phase) {
    case 'publishing':
      return `Approved → ${PUBLISH_STEPS[Math.max(step, 0)]?.label ?? 'Publishing'}`;
    case 'published':
      return 'Published to YouTube · recorded in the publish ledger';
    case 'why':
      return 'Rejected · the bot asks why';
    case 'rejected':
      return reason?.route
        ? `“${reason.label}” → back to ${labelOf(reason.route)}. Nothing was published.`
        : 'Run ended at Approval. Nothing was published.';
    default:
      return 'Paused at Approval: nothing publishes until a person taps Approve';
  }
}

// progress: { phase, step, reason } from the phone's TelegramChat
export function PipelineStages({ progress }) {
  return (
    <div className={styles.run} data-phase={progress.phase}>
      <ol className={styles.row} aria-label="The pipeline run">
        {STAGES.map(stage => {
          const state = stateOf(stage, progress);
          return (
            <li key={stage.id} className={styles.stage} data-state={state}>
              <span className={styles.label}>{stage.label}</span>
            </li>
          );
        })}
      </ol>
      <p className={styles.status} role="status">
        {statusLine(progress)}
      </p>
    </div>
  );
}
