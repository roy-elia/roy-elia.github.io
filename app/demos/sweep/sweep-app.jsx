import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DiskMap } from './disk-map';
import { Glyph, Ring } from './sweep-icons';
import {
  MALWARE_FILES,
  formatBytes,
  formatCount,
  initialTicked,
  malwarePaths,
  scanPaths,
  sumSize,
  toolItems,
  tools,
} from './sweep-data';
import styles from './sweep-app.module.css';

// An interactive recreation of Sweep's SwiftUI window, built from the app's own layout, wording and
// colours (DESIGN.md, DesignTokens.swift), running on sample data. Nothing here touches real files.

const SCAN_STEP_MS = 650;
const WORK_STEP_MS = 700;
const MALWARE_MS = 3600;

// Module tints from Theme.swift, used on icons only
const sidebar = [
  {
    title: 'Care',
    items: [
      { id: 'quickCheck', title: 'Quick Check', icon: 'sparkles', tint: '#0B8F78' },
      { id: 'cleanup', title: 'Cleanup', icon: 'cleanup', tint: '#2F9E57', live: true },
      {
        id: 'protection',
        title: 'Protection',
        icon: 'shield',
        tint: '#2E7DD1',
        live: true,
      },
      { id: 'performance', title: 'Performance', icon: 'bolt', tint: '#C77A12' },
      { id: 'applications', title: 'Applications', icon: 'apps', tint: '#4A6FD6' },
    ],
  },
  {
    title: 'Files',
    items: [
      { id: 'clutter', title: 'Duplicates & Clutter', icon: 'folder', tint: '#1590A6' },
      { id: 'diskMap', title: 'Disk Map', icon: 'diskMap', tint: '#6C8A1F', live: true },
      { id: 'cloudFiles', title: 'Cloud Files', icon: 'cloud', tint: '#3A86C8' },
    ],
  },
  {
    title: 'Tools',
    items: [
      { id: 'toolkit', title: 'Toolkit', icon: 'layers', tint: '#8A6A3D' },
      { id: 'activity', title: 'Activity', icon: 'activity', tint: '#5F7388' },
    ],
  },
];

export const steps = [
  { id: 'scan', title: 'Scan' },
  { id: 'review', title: 'Review every item' },
  { id: 'clean', title: 'Clean' },
  { id: 'malware', title: 'Malware check' },
  { id: 'map', title: 'Disk map' },
];

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

// Runs `tick(elapsed)` every ~90 ms while `on`; `tick` returns true to stop
function useTicker(on, tick) {
  const tickRef = useRef(tick);
  tickRef.current = tick;
  useEffect(() => {
    if (!on) return;
    const start = performance.now();
    const id = setInterval(() => {
      if (tickRef.current(performance.now() - start)) clearInterval(id);
    }, 90);
    return () => clearInterval(id);
  }, [on]);
}

// Moves focus into a sheet or alert when it opens and back to where it came from when it closes;
// Esc closes it without closing the whole demo
function useModal(ref, onClose) {
  useEffect(() => {
    const opener = document.activeElement;
    const el = ref.current;
    const target = el?.querySelector('[data-autofocus]') ?? el;
    target?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, [ref]);
  return event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    // Keep Tab inside the sheet
    if (event.key === 'Tab') {
      const nodes = [
        ...ref.current.querySelectorAll(
          'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'
        ),
      ];
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };
}

export function SweepApp({ actions }) {
  const reduced = usePrefersReducedMotion();
  const [module, setModule] = useState('cleanup');

  // Cleanup
  const [phase, setPhase] = useState('intro');
  const [scanT, setScanT] = useState(0);
  const [lastScan, setLastScan] = useState('3 days ago');
  const [ticked, setTicked] = useState(initialTicked);
  const [cleaned, setCleaned] = useState(() => new Set());
  const [work, setWork] = useState(null);
  const [lastRun, setLastRun] = useState(null);
  const [manager, setManager] = useState(null);
  const [alert, setAlert] = useState(null);
  const [cleanedOnce, setCleanedOnce] = useState(false);

  // Protection
  const [malware, setMalware] = useState('intro');
  const [malwareT, setMalwareT] = useState(0);

  // Tour progress
  const [done, setDone] = useState(() => new Set());
  const mark = useCallback(
    id => setDone(prev => (prev.has(id) ? prev : new Set(prev).add(id))),
    []
  );

  const items = useMemo(
    () => new Map(tools.flatMap(t => toolItems(t).map(i => [i.id, { ...i, tool: t }]))),
    []
  );
  const remaining = tool => toolItems(tool).filter(i => !cleaned.has(i.id));
  const selected = tool => remaining(tool).filter(i => ticked.has(i.id));
  const trashTools = tools.filter(t => t.action === 'trash');
  const junkTotal = sumSize(trashTools.flatMap(remaining));
  const toolsWithFindings = tools.filter(t => remaining(t).length).length;

  const scanTotal = tools.length * SCAN_STEP_MS;
  useTicker(phase === 'scanning', t => {
    setScanT(t);
    if (t < scanTotal) return false;
    setPhase('results');
    setLastScan('just now');
    mark('scan');
    return true;
  });

  useTicker(phase === 'working', t => {
    const index = Math.floor(t / WORK_STEP_MS);
    setWork(prev => (prev && prev.index !== index ? { ...prev, index } : prev));
    if (!work || index < work.tools.length) return false;
    setCleaned(prev => new Set([...prev, ...work.ids]));
    setLastRun({ ids: work.ids, freed: work.freed });
    setCleanedOnce(true);
    setPhase('done');
    mark('clean');
    return true;
  });

  useTicker(malware === 'scanning', t => {
    setMalwareT(t);
    if (t < MALWARE_MS) return false;
    setMalware('done');
    mark('malware');
    return true;
  });

  const openManager = tool => {
    setManager({ tool });
    mark('review');
  };

  const askClean = ids => {
    if (!ids.length) return;
    setAlert({ kind: 'clean', ids });
  };

  const startClean = ids => {
    const picked = ids.map(id => items.get(id));
    const byTool = tools
      .map(t => ({
        id: t.id,
        title: t.title,
        size: sumSize(picked.filter(i => i.tool.id === t.id)),
      }))
      .filter(t => t.size > 0);
    setManager(null);
    setAlert(null);
    setWork({ ids, tools: byTool, index: 0, freed: sumSize(picked) });
    setPhase('working');
  };

  const undo = () => {
    if (!lastRun) return;
    setCleaned(prev => {
      const next = new Set(prev);
      for (const id of lastRun.ids) next.delete(id);
      return next;
    });
    setLastRun(null);
    setCleanedOnce(false);
    setPhase('results');
  };

  const startOver = which => {
    setAlert(null);
    if (which === 'protection') {
      setMalware('intro');
      setMalwareT(0);
      return;
    }
    setPhase('intro');
    setScanT(0);
    setTicked(initialTicked());
    setCleaned(new Set());
    setLastRun(null);
    setCleanedOnce(false);
  };

  const goModule = id => {
    setModule(id);
    setManager(null);
    if (id === 'diskMap') mark('map');
  };

  // The one-line hint above the window
  let hint;
  if (alert?.kind === 'clean')
    hint = 'Nothing has moved yet. Confirm, or cancel to keep everything.';
  else if (alert) hint = 'Starting over discards these results; no files change.';
  else if (module === 'protection') {
    hint =
      malware === 'intro'
        ? 'Press Scan to check the sample files against YARA malware rules.'
        : malware === 'scanning'
        ? 'Checking each file against the rules. Nothing is changed or uploaded.'
        : 'No threats in the sample files. Try Disk Map next.';
  } else if (module === 'diskMap') {
    hint =
      'Each bubble is a folder, sized by what it holds. Click or tap one to open it; Back returns.';
  } else if (manager) {
    hint = 'Every item, with its size. Untick anything you want to keep, then Clean Up.';
  } else {
    hint = {
      intro: 'Press Scan. Sweep only lists what it finds; nothing changes yet.',
      scanning: 'Scanning the sample home folder…',
      results:
        'Nothing has changed yet. Open See All Junk or Review to check every item first.',
      working: 'Moving only the ticked items to the Trash…',
      done: 'Cleaned. Undo puts everything back; Done returns to the start.',
    }[phase];
  }

  let currentStep = 'scan';
  if (module === 'protection') currentStep = 'malware';
  else if (module === 'diskMap') currentStep = 'map';
  else if (phase === 'working' || phase === 'done' || alert?.kind === 'clean')
    currentStep = 'clean';
  else if (manager || phase === 'results') currentStep = 'review';

  const jump = id => {
    setAlert(null);
    if (id === 'malware') return goModule('protection');
    if (id === 'map') return goModule('diskMap');
    goModule('cleanup');
    if (id === 'review' && (phase === 'results' || phase === 'done')) {
      if (phase === 'done') setPhase('results');
      openManager('all');
    }
  };

  // Badges at the trailing edge of the sidebar rows
  const badge = id => {
    if (id === 'cleanup') {
      if (phase === 'scanning' || phase === 'working')
        return <Ring fraction={phase === 'scanning' ? scanT / scanTotal : null} />;
      if (cleanedOnce && phase === 'intro') return <Glyph name="check" size={12} />;
      if (phase !== 'intro') return toolsWithFindings || null;
    }
    if (id === 'protection') {
      if (malware === 'scanning') return <Ring fraction={malwareT / MALWARE_MS} />;
      if (malware === 'done') return <Glyph name="check" size={12} />;
    }
    if (id === 'toolkit') return 'New';
    return null;
  };

  const modal = Boolean(manager || alert);
  const title = { cleanup: 'Cleanup', protection: 'Protection', diskMap: 'Disk Map' }[
    module
  ];
  const hasResults =
    module === 'cleanup'
      ? phase === 'results'
      : module === 'protection' && malware === 'done';

  let primary = null;
  if (module === 'cleanup' && (phase === 'intro' || phase === 'scanning')) {
    primary =
      phase === 'intro' ? (
        <button
          type="button"
          className={styles.primary}
          onClick={() => setPhase('scanning')}
        >
          Scan
        </button>
      ) : (
        <button
          type="button"
          className={styles.secondary}
          onClick={() => setPhase('intro')}
        >
          Stop
        </button>
      );
  }
  if (module === 'protection' && malware !== 'done') {
    primary =
      malware === 'intro' ? (
        <button
          type="button"
          className={styles.primary}
          onClick={() => setMalware('scanning')}
        >
          Scan
        </button>
      ) : (
        <button
          type="button"
          className={styles.secondary}
          onClick={() => setMalware('intro')}
        >
          Stop
        </button>
      );
  }

  return (
    <div className={styles.stage} data-reduced={reduced || undefined}>
      <div className={styles.main}>
        <div className={styles.bar}>
          <p className={styles.hint} aria-live="polite" data-sweep-hint>
            {hint}
          </p>
          <div className={styles.barActions}>{actions}</div>
        </div>

        <div className={styles.screen}>
          <div className={styles.window} data-sweep-window>
            <nav
              className={styles.sidebar}
              aria-label="Sweep modules"
              {...(modal ? { inert: '' } : {})}
            >
              <div className={styles.lights} aria-hidden>
                <span />
                <span />
                <span />
              </div>
              {sidebar.map(group => (
                <div key={group.title} className={styles.group}>
                  <p className={styles.groupTitle}>{group.title}</p>
                  <ul>
                    {group.items.map(entry => {
                      const b = badge(entry.id);
                      const inner = (
                        <>
                          <Glyph
                            name={entry.icon}
                            size={17}
                            style={{ color: entry.tint }}
                          />
                          <span className={styles.navLabel}>{entry.title}</span>
                          {b != null && <span className={styles.badge}>{b}</span>}
                        </>
                      );
                      return (
                        <li key={entry.id}>
                          {entry.live ? (
                            <button
                              type="button"
                              className={styles.navItem}
                              aria-current={module === entry.id ? 'page' : undefined}
                              aria-label={entry.title}
                              onClick={() => goModule(entry.id)}
                            >
                              {inner}
                            </button>
                          ) : (
                            <span
                              className={styles.navItem}
                              data-off
                              title="Not part of this demo"
                              aria-label={`${entry.title} (not part of this demo)`}
                            >
                              {inner}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>

            <div className={styles.content}>
              <div className={styles.toolbar} {...(modal ? { inert: '' } : {})}>
                {hasResults || module === 'diskMap' ? (
                  <span className={styles.toolbarTitle}>{title}</span>
                ) : null}
                {hasResults && (
                  <button
                    type="button"
                    className={styles.chip}
                    onClick={() => setAlert({ kind: 'startOver', module })}
                  >
                    <Glyph name="undo" size={14} />
                    Start Over
                  </button>
                )}
                <span className={styles.spacer} />
                {primary}
              </div>

              <div className={styles.page} key={module} {...(modal ? { inert: '' } : {})}>
                {module === 'cleanup' && (
                  <Cleanup
                    phase={phase}
                    scanT={scanT}
                    lastScan={lastScan}
                    junkTotal={junkTotal}
                    remaining={remaining}
                    selected={selected}
                    work={work}
                    lastRun={lastRun}
                    onReview={openManager}
                    onClean={tool => askClean(selected(tool).map(i => i.id))}
                    onUndo={undo}
                    onDone={() => setPhase('intro')}
                  />
                )}
                {module === 'protection' && <Protection state={malware} t={malwareT} />}
                {module === 'diskMap' && <DiskMap />}
              </div>

              {manager && (
                <Manager
                  focus={manager.tool}
                  remaining={remaining}
                  ticked={ticked}
                  setTicked={setTicked}
                  onClose={() => setManager(null)}
                  onClean={ids => askClean(ids)}
                  hidden={Boolean(alert)}
                />
              )}
              {alert?.kind === 'clean' && (
                <Alert
                  title={`Move ${alert.ids.length} ${
                    alert.ids.length === 1 ? 'item' : 'items'
                  } to the Trash?`}
                  message={`${formatBytes(
                    sumSize(alert.ids.map(id => items.get(id)))
                  )} of sample files. Unticked items stay where they are, and the last clean can be undone.`}
                  confirm="Move to Trash"
                  onCancel={() => setAlert(null)}
                  onConfirm={() => startClean(alert.ids)}
                />
              )}
              {alert?.kind === 'startOver' && (
                <Alert
                  title="Discard these results and scan again?"
                  message="The results go; no files change."
                  confirm="Start Over"
                  onCancel={() => setAlert(null)}
                  onConfirm={() => startOver(alert.module)}
                />
              )}
            </div>
          </div>
        </div>

        <ol className={styles.steps} aria-label="Things to try">
          {steps.map((step, i) => (
            <li key={step.id}>
              <button
                type="button"
                className={styles.step}
                aria-current={currentStep === step.id ? 'step' : undefined}
                data-done={done.has(step.id) || undefined}
                aria-label={`Step ${i + 1}: ${step.title}${
                  done.has(step.id) ? ' (done)' : ''
                }`}
                onClick={() => jump(step.id)}
              >
                <span className={styles.stepNumber}>
                  {done.has(step.id) ? (
                    <Glyph name="check" size={12} />
                  ) : (
                    String(i + 1).padStart(2, '0')
                  )}
                </span>
                <span className={styles.stepTitle}>{step.title}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function ToolCard({ tool, children, status, title }) {
  return (
    <article className={styles.card} data-tool={tool.id}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>{title ?? tool.title}</h3>
        <Glyph name={tool.icon} size={22} className={styles.cardIcon} />
      </div>
      <p className={styles.cardBlurb}>{tool.blurb}</p>
      {status}
      {children && <div className={styles.cardActions}>{children}</div>}
    </article>
  );
}

function Cleanup({
  phase,
  scanT,
  lastScan,
  junkTotal,
  remaining,
  selected,
  work,
  lastRun,
  onReview,
  onClean,
  onUndo,
  onDone,
}) {
  const doneRef = useRef(null);
  // The run's result takes focus, so keyboard users land on Done or Undo
  useEffect(() => {
    if (phase === 'done') doneRef.current?.focus({ preventScroll: true });
  }, [phase]);
  if (phase === 'working' || phase === 'done') {
    const finished = phase === 'done';
    return (
      <div className={styles.panel} data-view={phase}>
        <div className={styles.emblem} aria-hidden>
          <Glyph name="cleanup" size={64} />
        </div>
        <div className={styles.panelBody}>
          {finished ? (
            <>
              <h2 className={styles.panelTitle}>Cleanup finished</h2>
              <div className={styles.amount}>
                <span className={styles.amountBadge}>
                  <Glyph name="check" size={22} />
                </span>
                <div>
                  <p className={styles.amountLine} data-freed>
                    {formatBytes(lastRun?.freed ?? 0)} junk removed
                  </p>
                  <p className={styles.amountSub}>successfully cleaned</p>
                </div>
              </div>
              <p className={styles.panelNote}>
                The ticked sample items went to the Trash. Anything you unticked is still
                listed.
              </p>
              <div className={styles.panelActions}>
                <button type="button" className={styles.secondary} onClick={onUndo}>
                  Undo
                </button>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={onDone}
                  ref={doneRef}
                >
                  Done
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 className={styles.panelTitle}>Cleaning…</h2>
              <ul className={styles.workSteps} aria-label="Cleaning steps">
                {work?.tools.map((t, i) => {
                  const state =
                    i < work.index ? 'done' : i === work.index ? 'running' : 'waiting';
                  return (
                    <li key={t.id} data-state={state}>
                      <span>{t.title}</span>
                      <span className={styles.workSize}>{formatBytes(t.size)}</span>
                      <span className={styles.workState} aria-label={state}>
                        {state === 'done' ? (
                          <Glyph name="check" size={14} />
                        ) : state === 'running' ? (
                          <Ring className={styles.spin} />
                        ) : (
                          <span className={styles.dot} />
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
    );
  }

  if (phase === 'results') {
    return (
      <div className={styles.results} data-view="results">
        <div className={styles.resultsHead}>
          <h2 className={styles.headline}>
            {junkTotal > 0
              ? `${formatBytes(junkTotal)} of junk found.`
              : 'No junk left to clean.'}
          </h2>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => onReview('all')}
          >
            See All Junk
          </button>
        </div>
        <div className={styles.cards}>
          {tools.map(tool => {
            const left = remaining(tool);
            const picked = selected(tool);
            const reveal = tool.action === 'reveal';
            const found = sumSize(left);
            return (
              <ToolCard
                key={tool.id}
                tool={tool}
                title={
                  left.length ? `${formatBytes(found)} of ${tool.title}` : tool.title
                }
                status={
                  <p className={styles.cardStatus}>
                    {!left.length ? (
                      <>
                        <Glyph name="check" size={12} /> Done
                      </>
                    ) : reveal ? (
                      `${left.length} apps · report only`
                    ) : (
                      `${picked.length} of ${left.length} items selected · ${formatBytes(
                        sumSize(picked)
                      )}`
                    )}
                  </p>
                }
              >
                {left.length > 0 && (
                  <button
                    type="button"
                    className={styles.chip}
                    onClick={() => onReview(tool.id)}
                    aria-label={`Review ${tool.title}`}
                  >
                    Review
                  </button>
                )}
                {!reveal && picked.length > 0 && (
                  <button
                    type="button"
                    className={styles.chipProminent}
                    onClick={() => onClean(tool)}
                    aria-label={`Clean ${tool.title}`}
                  >
                    Clean
                  </button>
                )}
              </ToolCard>
            );
          })}
        </div>
      </div>
    );
  }

  // Landing page, also shown while scanning (state on the cards)
  const scanning = phase === 'scanning';
  const active = Math.floor(scanT / SCAN_STEP_MS);
  const path = scanPaths[Math.floor(scanT / 300) % scanPaths.length];
  return (
    <div className={styles.landing} data-view={phase}>
      <header className={styles.intro}>
        <span className={styles.introIcon} aria-hidden>
          <Glyph name="cleanup" size={30} />
        </span>
        <div>
          <h2 className={styles.title}>Cleanup</h2>
          <p className={styles.subtitle}>
            System junk, AI app caches, Mail attachments, Trash bins and extra binaries.
          </p>
        </div>
      </header>
      <div className={styles.cards}>
        {tools.map((tool, i) => {
          let status = (
            <>
              <span className={styles.readyDot} /> Ready
            </>
          );
          if (scanning && i === active) {
            status = (
              <>
                <Ring
                  fraction={(scanT % SCAN_STEP_MS) / SCAN_STEP_MS}
                  className={styles.ring}
                />{' '}
                Scanning…
              </>
            );
          } else if (scanning && i < active) {
            status = (
              <>
                <Glyph name="check" size={12} /> {formatBytes(sumSize(toolItems(tool)))}{' '}
                found
              </>
            );
          } else if (scanning) {
            status = (
              <>
                <span className={styles.waitDot} /> Waiting
              </>
            );
          }
          return (
            <ToolCard
              key={tool.id}
              tool={tool}
              status={
                <p
                  className={styles.cardStatus}
                  data-active={(scanning && i === active) || undefined}
                >
                  {status}
                </p>
              }
            />
          );
        })}
      </div>
      <p className={styles.summary}>
        <Glyph name="clock" size={15} />
        {scanning ? (
          <span className={styles.path}>{path}</span>
        ) : (
          <span>
            {tools.length} checks · Last scan {lastScan}
          </span>
        )}
      </p>
    </div>
  );
}

function Protection({ state, t }) {
  const running = state === 'scanning';
  const safe = state === 'done';
  const files = running ? Math.round((t / MALWARE_MS) * MALWARE_FILES) : MALWARE_FILES;
  const path = malwarePaths[Math.floor(t / 260) % malwarePaths.length];
  return (
    <div className={styles.landing} data-view={`protection-${state}`}>
      <header className={styles.intro}>
        <span className={styles.introIcon} data-tint="protection" aria-hidden>
          <Glyph name="shield" size={28} />
        </span>
        <div>
          <h2 className={styles.title}>Protection</h2>
          <p className={styles.subtitle}>
            A malware scan with YARA rules, run on this Mac only.
          </p>
        </div>
      </header>
      <div className={styles.protect}>
        <article className={styles.malwareCard} data-state={state}>
          <h3 className={styles.malwareTitle}>
            {running ? 'Checking for threats...' : safe ? 'No threats' : 'Threat Removal'}
          </h3>
          <p className={styles.cardBlurb}>
            {running
              ? 'Scanning quietly while you work. It may take a few minutes.'
              : safe
              ? 'No sample file matched a malware rule. There is nothing to remove.'
              : "Files that match Apple's XProtect malware rules and the malware sources in Settings, plus background programs and browser add-ons to review."}
          </p>
          <div className={styles.malwareEmblem}>
            <span
              className={styles.octagon}
              data-running={running || undefined}
              aria-hidden
            >
              <Glyph name="shield" size={46} />
            </span>
            {safe && (
              <span className={styles.safeShield} aria-hidden>
                <Glyph name="shieldCheck" size={30} />
              </span>
            )}
          </div>
          <p className={styles.malwareCaption} aria-live="off">
            {running ? (
              <span className={styles.path}>{path}</span>
            ) : safe ? (
              `${formatCount(MALWARE_FILES)} files scanned`
            ) : (
              ' '
            )}
          </p>
          {running && (
            <p className={styles.malwareCount}>
              {files.toLocaleString('en-US')} files checked
            </p>
          )}
        </article>
        <aside className={styles.rules}>
          <h3>What it checks</h3>
          <ul>
            <li>
              <strong>YARA rules</strong> from Apple&apos;s XProtect, run by the libyara
              built into Sweep.
            </li>
            <li>
              <strong>ClamAV signatures</strong> for macOS, converted to YARA rules when
              ClamAV is installed.
            </li>
            <li>
              <strong>Local only.</strong> Files are read on the Mac; nothing is uploaded.
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}

function Manager({ focus, remaining, ticked, setTicked, onClose, onClean, hidden }) {
  const ref = useRef(null);
  const onKeyDown = useModal(ref, onClose);
  const [view, setView] = useState(focus);
  const listed = tools.filter(t => remaining(t).length);
  const shown = view === 'all' ? listed : listed.filter(t => t.id === view);

  const removable = listed.filter(t => t.action === 'trash').flatMap(remaining);
  const picked = removable.filter(i => ticked.has(i.id));

  const setMany = (list, on) =>
    setTicked(prev => {
      const next = new Set(prev);
      for (const i of list) on ? next.add(i.id) : next.delete(i.id);
      return next;
    });
  const toggle = id =>
    setTicked(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const scope = shown.filter(t => t.action === 'trash').flatMap(remaining);
  const label = view === 'all' ? 'All Junk' : listed.find(t => t.id === view)?.title;

  return (
    <div className={styles.scrim} hidden={hidden || undefined}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Esc and Tab inside the sheet */}
      <div
        ref={ref}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sweep-manager-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-sweep-manager
      >
        <header className={styles.sheetHead}>
          <div>
            <h2 id="sweep-manager-title" className={styles.sheetTitle}>
              Review {label}
            </h2>
            <p className={styles.sheetSub}>
              Every item Sweep found. Nothing changes until you press Clean Up.
            </p>
          </div>
          <button type="button" className={styles.chip} onClick={onClose} data-autofocus>
            Close
          </button>
        </header>
        <div className={styles.sheetBody}>
          <ul className={styles.sheetTools} aria-label="Tools">
            {[{ id: 'all', title: 'All Junk' }, ...listed].map(t => {
              const list = t.id === 'all' ? removable : remaining(t);
              const size =
                t.id === 'all' || t.action === 'trash'
                  ? sumSize(list.filter(i => ticked.has(i.id)))
                  : sumSize(list);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    className={styles.sheetTool}
                    aria-pressed={view === t.id}
                    onClick={() => setView(t.id)}
                  >
                    <span>{t.title}</span>
                    <span className={styles.sheetToolSize}>{formatBytes(size)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className={styles.sheetList}>
            <p className={styles.sortRow}>
              <span>Sort by: Size</span>
              <span>
                <button
                  type="button"
                  className={styles.link}
                  onClick={() => setMany(scope, true)}
                >
                  Select All
                </button>
                <button
                  type="button"
                  className={styles.link}
                  onClick={() => setMany(scope, false)}
                >
                  Select None
                </button>
              </span>
            </p>
            {shown.map(tool =>
              tool.groups.map(group => {
                const list = group.items
                  .filter(i => remaining(tool).includes(i))
                  .sort((a, b) => b.size - a.size);
                if (!list.length) return null;
                const reveal = tool.action === 'reveal';
                const on = list.filter(i => ticked.has(i.id)).length;
                return (
                  <section key={`${tool.id}-${group.title}`} className={styles.itemGroup}>
                    <h3 className={styles.groupHead}>
                      {!reveal && (
                        <input
                          type="checkbox"
                          checked={on === list.length}
                          ref={el =>
                            el && (el.indeterminate = on > 0 && on < list.length)
                          }
                          onChange={() => setMany(list, on !== list.length)}
                          aria-label={`Select all ${group.title}`}
                        />
                      )}
                      <span>{group.title}</span>
                      {view === 'all' && (
                        <span className={styles.groupTool}>{tool.title}</span>
                      )}
                      <span className={styles.groupSize}>
                        {formatBytes(sumSize(list))}
                      </span>
                    </h3>
                    {reveal && <p className={styles.revealNote}>{tool.blurb}</p>}
                    <ul>
                      {list.map(i => (
                        <li
                          key={i.id}
                          className={styles.itemRow}
                          data-off={(!reveal && !ticked.has(i.id)) || undefined}
                        >
                          {reveal ? (
                            <span className={styles.itemInfo}>
                              <Glyph name="cpu" size={15} className={styles.itemIcon} />
                              <span className={styles.itemText}>
                                <span className={styles.itemName}>{i.name}</span>
                                <span className={styles.itemPath}>{i.path}</span>
                              </span>
                            </span>
                          ) : (
                            <label
                              className={styles.itemInfo}
                              htmlFor={`sweep-item-${i.id}`}
                              aria-label={`${i.name}, ${formatBytes(i.size)}`}
                            >
                              <input
                                id={`sweep-item-${i.id}`}
                                type="checkbox"
                                checked={ticked.has(i.id)}
                                onChange={() => toggle(i.id)}
                              />
                              <span className={styles.itemText}>
                                <span className={styles.itemName}>{i.name}</span>
                                <span className={styles.itemPath}>{i.path}</span>
                              </span>
                            </label>
                          )}
                          <span className={styles.itemSize}>{formatBytes(i.size)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })
            )}
          </div>
        </div>
        <footer className={styles.sheetFoot}>
          <p className={styles.count} aria-live="polite" data-sweep-count>
            {picked.length ? (
              <>
                <strong>
                  {picked.length} {picked.length === 1 ? 'Item' : 'Items'} Selected
                </strong>
                <span aria-hidden> | </span>
                <span>{formatBytes(sumSize(picked))}</span>
              </>
            ) : (
              <>
                <strong>No Items Selected</strong>
                <span aria-hidden> | </span>
                <span>0 KB</span>
              </>
            )}
          </p>
          <button
            type="button"
            className={styles.primary}
            disabled={!picked.length}
            onClick={() => onClean(picked.map(i => i.id))}
          >
            Clean Up
          </button>
        </footer>
      </div>
    </div>
  );
}

function Alert({ title, message, confirm, onCancel, onConfirm }) {
  const ref = useRef(null);
  const onKeyDown = useModal(ref, onCancel);
  return (
    <div className={styles.scrim} data-alert>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Esc and Tab inside the alert */}
      <div
        ref={ref}
        className={styles.alert}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sweep-alert-title"
        aria-describedby="sweep-alert-message"
        onKeyDown={onKeyDown}
      >
        <span className={styles.alertIcon} aria-hidden>
          <Glyph name="cleanup" size={30} />
        </span>
        <h2 id="sweep-alert-title" className={styles.alertTitle}>
          {title}
        </h2>
        <p id="sweep-alert-message" className={styles.alertMessage}>
          {message}
        </p>
        <div className={styles.alertButtons}>
          <button type="button" className={styles.secondary} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={onConfirm}
            data-autofocus
          >
            {confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
