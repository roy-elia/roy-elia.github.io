import { VisuallyHidden } from '~/components/visually-hidden';
import { animate, useReducedMotion } from 'framer-motion';
import { memo, useEffect, useRef } from 'react';
import { classes } from '~/utils/style';
import styles from './decoder-text.module.css';

// Numbers and symbols that trickle into place before resolving to the real text. A glyph
// is drawn over its letter's own space, so each letter only gets glyphs that fit there
const narrowGlyphs = '1!/[]{}';
const glyphs = '0123456789$+=<>?~^/*{}';
const wideGlyphs = `${glyphs}#%&@`;

// What a character shows. Every character keeps its own real letter in the page the whole
// time, so the line has its final width and line breaks from the first frame; a glyph is
// drawn over the letter's own space, and nothing beside it moves.
const Show = { Hidden: 'hidden', Glyph: 'glyph', Value: 'value', Settled: 'settled' };

// How often a scrambling character may swap to a new glyph
const GLYPH_HOLD_MS = 50;

/** How long a slow decode of `text` takes, in seconds */
export function decodeDuration(text) {
  return Math.min(0.6, Math.max(0.45, text.length * 0.03));
}

/** How long a headline decode of `text` takes, in seconds */
function shuffleDuration(text) {
  return Math.min(0.5, Math.max(0.35, text.length * 0.035));
}

const escapeChar = value =>
  value === '<' ? '&lt;' : value === '>' ? '&gt;' : value === '&' ? '&amp;' : value;

/** The line as the page holds it: one span per character */
export const lineMarkup = (text, show = Show.Value) =>
  text
    .split('')
    .map(value => `<span class="${styles[show]}">${escapeChar(value)}</span>`)
    .join('');

export function glyphFor(letter) {
  const set = /[ijlrtfI.,'!]/.test(letter)
    ? narrowGlyphs
    : /[mwA-Z]/.test(letter)
      ? wideGlyphs
      : glyphs;
  return set[Math.floor(Math.random() * set.length)];
}

// Every character gets its own window, as a fraction of the run, in which it shows a
// changing glyph before settling (Justin Windle's TextScramble). Windows lean left to
// right with some jitter, so the word resolves rather than types.
export function makeSchedule(length) {
  return Array.from({ length }, (_, index) => {
    const lean = length > 1 ? index / (length - 1) : 0;
    const start = lean * 0.3 + Math.random() * 0.1;
    const end = Math.min(1, start + 0.35 + lean * 0.2 + Math.random() * 0.15);
    return { start, end };
  });
}

/** What the character with this window shows at `progress` (0 to 1) */
export function showAt({ start, end }, progress, before) {
  if (progress >= end) return Show.Settled;
  return progress < start ? before : Show.Glyph;
}

/**
 * Text that decodes into place. `slow` is for the hero: its text is readable from the
 * first paint and the scramble plays over it. Otherwise the line stays blank (at its full
 * size) until `start`.
 */
export const DecoderText = memo(
  ({ text, start = true, delay = 0, slow = false, className, ...rest }) => {
    const container = useRef();
    const reduceMotion = useReducedMotion();
    const before = slow ? Show.Value : Show.Hidden;
    // The same string on every render, so React never rewrites what the animation drew
    const markup = lineMarkup(text, before);

    useEffect(() => {
      const spans = [...container.current.children];
      const show = (span, state) => {
        if (span.className !== styles[state]) span.className = styles[state];
      };

      if (reduceMotion) {
        spans.forEach(span => show(span, Show.Value));
        return;
      }
      if (!start) return;

      const schedule = makeSchedule(spans.length);
      let lastRefresh = -Infinity;
      let tween;

      const draw = progress => {
        const now = performance.now();
        const refresh = now - lastRefresh >= GLYPH_HOLD_MS;
        if (refresh) lastRefresh = now;

        spans.forEach((span, index) => {
          // A space has nothing to scramble
          const state =
            text[index] === ' ' ? Show.Value : showAt(schedule[index], progress, before);
          if (state === Show.Glyph) {
            // Not every glyph changes on every tick, only some of them
            if (!span.dataset.glyph || (refresh && Math.random() > 0.5)) {
              span.dataset.glyph = glyphFor(text[index]);
            }
          }
          show(span, state);
        });
      };

      const timer = setTimeout(() => {
        // Timed, not a spring, so a line always settles on time
        tween = animate(0, 1, {
          duration: slow ? decodeDuration(text) : shuffleDuration(text),
          ease: 'linear',
          onUpdate: draw,
          onComplete: () => draw(1),
        });
      }, delay);

      return () => {
        clearTimeout(timer);
        tween?.stop();
      };
    }, [before, delay, reduceMotion, slow, start, text]);

    return (
      <span className={classes(styles.text, className)} {...rest}>
        <VisuallyHidden className={styles.label}>{text}</VisuallyHidden>
        <span
          aria-hidden
          className={styles.content}
          ref={container}
          dangerouslySetInnerHTML={{ __html: markup }}
        />
      </span>
    );
  }
);
