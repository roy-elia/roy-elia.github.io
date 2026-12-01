import { useMemo, useState } from 'react';
import { Glyph } from './sweep-icons';
import {
  fitCircles,
  formatBytes,
  home,
  nodeAt,
  nodeCount,
  nodeSize,
  packCircles,
} from './sweep-data';
import styles from './sweep-app.module.css';

const W = 420;
const H = 360;

// Disk Map: the folder list on the left, a bubble per child on the right (sized by what it
// holds), and a path bar to walk back out. Click a folder in either to open it.
export function DiskMap() {
  const [path, setPath] = useState([]);
  const [ahead, setAhead] = useState([]);
  const [hover, setHover] = useState(null);
  const node = nodeAt(home, path);

  const children = useMemo(
    () =>
      [...node.children]
        .map(child => ({ ...child, total: nodeSize(child) }))
        .sort((a, b) => b.total - a.total),
    [node]
  );

  const circles = useMemo(() => {
    const areas = children.map(c => c.total);
    const maxR = Math.sqrt(Math.max(...areas));
    return fitCircles(packCircles(areas, maxR * 0.06), W, H, 6);
  }, [children]);

  const open = child => {
    if (!child.children) return;
    setPath([...path, child.name]);
    setAhead([]);
    setHover(null);
  };
  const back = () => {
    if (!path.length) return;
    setAhead([path[path.length - 1], ...ahead]);
    setPath(path.slice(0, -1));
    setHover(null);
  };
  const forward = () => {
    if (!ahead.length) return;
    setPath([...path, ahead[0]]);
    setAhead(ahead.slice(1));
    setHover(null);
  };

  const size = nodeSize(node);
  const count = nodeCount(node);
  const crumbs = ['home', ...path];

  return (
    <div className={styles.diskMap} data-module-view="diskMap">
      <div className={styles.pathBar}>
        <div className={styles.pathNav}>
          <button
            type="button"
            className={styles.navButton}
            onClick={back}
            disabled={!path.length}
            aria-label="Back"
          >
            <Glyph name="back" size={14} />
          </button>
          <button
            type="button"
            className={styles.navButton}
            onClick={forward}
            disabled={!ahead.length}
            aria-label="Forward"
          >
            <Glyph name="forward" size={14} />
          </button>
        </div>
        <nav className={styles.crumbs} aria-label="Folder path">
          {crumbs.map((name, i) => {
            const last = i === crumbs.length - 1;
            return (
              <span key={`${name}-${i}`} className={styles.crumb}>
                {i > 0 && <span aria-hidden>›</span>}
                {last ? (
                  <span aria-current="location">
                    <Glyph name="folder" size={14} className={styles.crumbIcon} />
                    {name}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAhead([...path.slice(i), ...ahead]);
                      setPath(path.slice(0, i));
                    }}
                  >
                    {name}
                  </button>
                )}
              </span>
            );
          })}
        </nav>
      </div>

      <div className={styles.mapBody}>
        <div className={styles.mapList}>
          <div className={styles.mapHead}>
            <Glyph name="folder" size={34} className={styles.mapFolder} />
            <div>
              <p className={styles.mapName}>{node.name}</p>
              <p className={styles.mapMeta}>
                {formatBytes(size)} <span aria-hidden>|</span> {count}{' '}
                {count === 1 ? 'item' : 'items'}
              </p>
            </div>
          </div>
          <ul className={styles.mapRows} aria-label={`Contents of ${node.name}, by size`}>
            {children.map(child => {
              const folder = Boolean(child.children);
              const content = (
                <>
                  <Glyph
                    name={folder ? 'folder' : 'doc'}
                    size={18}
                    className={folder ? styles.rowFolder : styles.rowDoc}
                  />
                  <span className={styles.rowName}>{child.name}</span>
                  <span className={styles.rowSize}>{formatBytes(child.total)}</span>
                </>
              );
              return (
                <li
                  key={child.name}
                  data-hover={hover === child.name || undefined}
                  onPointerEnter={() => setHover(child.name)}
                  onPointerLeave={() => setHover(null)}
                >
                  {folder ? (
                    <button
                      type="button"
                      className={styles.mapRow}
                      onClick={() => open(child)}
                      onFocus={() => setHover(child.name)}
                      onBlur={() => setHover(null)}
                      aria-label={`Open ${child.name}, ${formatBytes(child.total)}`}
                    >
                      {content}
                    </button>
                  ) : (
                    <div className={styles.mapRow}>{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <svg
          key={path.join('/')}
          className={styles.bubbles}
          viewBox={`0 0 ${W} ${H}`}
          role="group"
          aria-label={`Bubble map of ${node.name}`}
        >
          {children.map((child, i) => {
            const c = circles[i];
            if (!c) return null;
            const folder = Boolean(child.children);
            const label = `${child.name}, ${formatBytes(child.total)}`;
            const showIcon = c.r > 44;
            const showName = c.r > 20;
            const showSize = c.r > 30;
            const iconSize = Math.min(48, c.r * 0.55);
            const textY = showIcon ? c.y + iconSize * 0.55 : c.y;
            const nameSize = Math.max(9, Math.min(14, c.r / 5));
            const maxChars = Math.max(3, Math.floor((c.r * 1.6) / (nameSize * 0.6)));
            const name =
              child.name.length > maxChars
                ? `${child.name.slice(0, maxChars - 1)}…`
                : child.name;
            return (
              <g
                key={child.name}
                className={styles.bubble}
                data-folder={folder || undefined}
                data-hover={hover === child.name || undefined}
                style={{ '--i': i, transformOrigin: `${c.x}px ${c.y}px` }}
                onPointerEnter={() => setHover(child.name)}
                onPointerLeave={() => setHover(null)}
                onClick={() => open(child)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    open(child);
                  }
                }}
                onFocus={() => setHover(child.name)}
                onBlur={() => setHover(null)}
                {...(folder
                  ? { role: 'button', tabIndex: 0, 'aria-label': `Open ${label}` }
                  : { role: 'img', 'aria-label': label })}
              >
                <title>{label}</title>
                <circle cx={c.x} cy={c.y} r={Math.max(c.r - 1, 1)} />
                {showIcon && (
                  <svg
                    x={c.x - iconSize / 2}
                    y={c.y - iconSize * 0.75}
                    width={iconSize}
                    height={iconSize}
                    viewBox="0 0 20 20"
                    className={folder ? styles.bubbleFolder : styles.bubbleDoc}
                    aria-hidden="true"
                  >
                    {folder ? (
                      <path d="M2.5 5.5A1.5 1.5 0 014 4h3.6l1.6 1.8H16a1.5 1.5 0 011.5 1.5v7.2A1.5 1.5 0 0116 16H4a1.5 1.5 0 01-1.5-1.5z" />
                    ) : (
                      <path d="M5 2.8h6.5L15 6.3v10.9H5z" />
                    )}
                  </svg>
                )}
                {showName && (
                  <text
                    x={c.x}
                    y={textY + (showIcon ? 10 : showSize ? -2 : 4)}
                    className={styles.bubbleName}
                    style={{ fontSize: nameSize }}
                  >
                    {name}
                  </text>
                )}
                {showSize && (
                  <text
                    x={c.x}
                    y={textY + (showIcon ? 26 : 13)}
                    className={styles.bubbleSize}
                    style={{ fontSize: Math.max(9, Math.min(13, c.r / 5.5)) }}
                  >
                    {formatBytes(child.total)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className={styles.mapFooter}>
        <div className={styles.disk}>
          <p>
            <strong>Macintosh HD</strong>
            <span>242 GB of 245 GB used</span>
          </p>
          <span className={styles.diskBar} aria-hidden>
            <span style={{ width: '98.8%' }} />
          </span>
        </div>
        <p className={styles.selection}>
          <Glyph name="info" size={14} />
          <strong>Nothing selected</strong>
          <span>0 KB</span>
        </p>
        <button type="button" className={styles.primary} disabled>
          Check and Remove
        </button>
      </div>
    </div>
  );
}
