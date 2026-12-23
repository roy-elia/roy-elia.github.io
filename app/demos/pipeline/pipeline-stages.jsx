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
const PUBLISH_INDEX = APPROVAL_INDEX + 1;

// The rail's one fill as the demo opens: when an ease-out over LANDING_MS passes each stage
export const LANDING_MS = 700;
const landingDelay = index =>
  index < APPROVAL_INDEX
    ? Math.round(LANDING_MS * (1 - Math.cbrt(1 - index / APPROVAL_INDEX)))
    : LANDING_MS * 0.6;

// Where the run stands for each phase of the phone's review
function stateOf(index, { phase, reason, running, runStep, landing }) {
  if (landing === 'before') return 'todo';
  if (running) {
    if (index < runStep) return 'done';
    return index === runStep ? 'active' : 'todo';
  }
  if (index < APPROVAL_INDEX) {
    if (phase === 'rejected' && STAGES[index].id === reason?.route) return 'back';
    return 'done';
  }
  if (index === APPROVAL_INDEX) {
    if (phase === 'review' || phase === 'why') return 'waiting';
    return phase === 'rejected' ? 'rejected' : 'done';
  }
  if (phase === 'publishing') return 'active';
  if (phase === 'published') return 'done';
  // The fail-closed check doing its job, not a crash: drawn as a safety stop
  if (phase === 'failed') return 'stopped';
  if (phase === 'rejected') return 'blocked';
  return 'todo';
}

// How far the accent fills the rail, in stages
function reachOf({ phase, running, runStep, landing }) {
  if (landing === 'before') return 0;
  if (running) return runStep;
  if (phase === 'publishing' || phase === 'failed') return APPROVAL_INDEX + 0.5;
  if (phase === 'published') return PUBLISH_INDEX;
  return APPROVAL_INDEX;
}

// The line under the rail: the stage in charge, then what it did or is waiting for
function statusOf({ phase, step, reason, running, runStep }) {
  if (running) {
    const stage = STAGES[runStep];
    return [`${stage.label}:`, RUN_FACTS[stage.id]];
  }
  switch (phase) {
    case 'publishing':
      return ['Publishing:', PUBLISH_STEPS[Math.max(step, 0)]?.label ?? 'Uploading'];
    case 'published':
      return ['Published', 'to YouTube and recorded in the publish ledger.'];
    case 'failed':
      return [
        'Safety stop, as designed:',
        'the file changed after approval, so its SHA-256 no longer matches and nothing uploads. Publishing fails closed.',
      ];
    case 'why':
      return ['Rejected:', 'the bot asks why.'];
    case 'rejected':
      return reason?.route
        ? [
            'Rejected:',
            `“${reason.label}” goes back to ${labelOf(
              reason.route
            )}. Nothing was published.`,
          ]
        : ['Rejected:', 'the run ends here. Nothing was published.'];
    default:
      return [
        'Waiting at Approval:',
        'nothing publishes until a person taps Approve on the phone.',
      ];
  }
}

// progress: { phase, step, reason } from the phone's TelegramChat, plus { running, runStep }
// while the stages before Approval play, and { landing }: 'before' the demo is open (an empty
// rail), 'filling' as the rail runs up to Approval, then null
// onJump(index): the visitor picked a stage label
export function PipelineStages({ progress, onJump }) {
  const routeIndex =
    !progress.running && progress.phase === 'rejected' && progress.reason?.route
      ? STAGES.findIndex(stage => stage.id === progress.reason.route)
      : -1;
  // The last publish step is the Short being up: the line says so as it reaches the laptop
  const up =
    progress.phase === 'publishing' && PUBLISH_STEPS[progress.step]?.id === 'done';
  const [lead, rest] = statusOf(up ? { ...progress, phase: 'published' } : progress);
  const tone =
    progress.phase === 'rejected' && !progress.running
      ? 'no'
      : progress.phase === 'failed' && !progress.running
        ? 'safe'
        : (up || progress.phase === 'published') && !progress.running
          ? 'ok'
          : undefined;

  return (
    <div
      className={styles.run}
      style={{ '--reach': reachOf(progress) }}
      data-landing={progress.landing || undefined}
      data-pipeline-run
    >
      <div className={styles.track}>
        <span className={styles.rail} aria-hidden />
        <span className={styles.fill} data-tone={tone} aria-hidden />
        {routeIndex >= 0 && (
          // The route a rejection takes: from Approval back to the stage that repairs it
          <svg
            key={progress.reason.id}
            className={styles.route}
            viewBox={`0 0 ${STAGES.length * 100} 40`}
            preserveAspectRatio="none"
            aria-hidden
          >
            <path
              d={`M ${APPROVAL_INDEX * 100 + 50} 40 C ${APPROVAL_INDEX * 100 + 50} 4, ${
                routeIndex * 100 + 50
              } 4, ${routeIndex * 100 + 50} 40`}
              pathLength="1"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        <ol className={styles.stages} aria-label="The pipeline run">
          {STAGES.map((stage, index) => {
            const state = stateOf(index, progress);
            return (
              <li
                key={stage.id}
                className={styles.stage}
                data-state={state}
                style={{ '--landing-delay': `${landingDelay(index)}ms` }}
              >
                <button
                  type="button"
                  className={styles.jump}
                  aria-label={`${stage.label}: go to this stage`}
                  aria-current={
                    state === 'active' || state === 'waiting' || state === 'stopped'
                      ? 'step'
                      : undefined
                  }
                  onClick={() => onJump?.(index)}
                >
                  <span className={styles.dot} aria-hidden />
                  <span className={styles.label}>{stage.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <p className={styles.status} data-tone={tone} role="status">
        <b>{lead}</b> {rest}
      </p>
    </div>
  );
}
