import { PUBLISH_STEPS, RUN_FACTS } from './pipeline-data';
import styles from './pipeline-stages.module.css';

// The LangGraph run behind the phone, node by node (graph.py -> build_graph). preflight and
// publication_options are checks between these stages and are left out to keep the row
// short; revision is drawn as the route back from Approval.
export const STAGES = [
  { id: 'scout', label: 'Scout' },
  { id: 'strategy', label: 'Strategy' },
  { id: 'render', label: 'Render' },
  { id: 'trend_intelligence', label: 'Trends' },
  { id: 'optimize', label: 'Optimize' },
  { id: 'approval', label: 'Approval' },
  { id: 'publish', label: 'Publish' },
];

const labelOf = id => STAGES.find(stage => stage.id === id)?.label ?? id;

// The index of Approval: the stages before it run before the phone gets anything
export const APPROVAL_INDEX = STAGES.findIndex(stage => stage.id === 'approval');

// Where the run stands for each phase of the phone's review
function stateOf(stage, { phase, reason, running, runStep }) {
  const before = APPROVAL_INDEX;
  const index = STAGES.findIndex(item => item.id === stage.id);
  if (running) {
    if (index < runStep) return 'done';
    return index === runStep ? 'active' : 'todo';
  }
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

function statusLine({ phase, step, reason, running, runStep }) {
  if (running) {
    const stage = STAGES[runStep];
    return `${stage.label}: ${RUN_FACTS[stage.id]}`;
  }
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

// progress: { phase, step, reason } from the phone's TelegramChat, plus { running, runStep }
// while the stages before Approval play
export function PipelineStages({ progress }) {
  return (
    <div className={styles.run} data-phase={progress.running ? 'running' : progress.phase}>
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
