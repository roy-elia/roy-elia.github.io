import { VisuallyHidden } from '~/components/visually-hidden';
import { animate, useReducedMotion } from 'framer-motion';
import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import { delay } from '~/utils/delay';
import { classes } from '~/utils/style';
import styles from './decoder-text.module.css';

// Numbers and symbols that trickle into place before resolving to the real text
const glyphs = '0123456789#$%&@*+=/<>{}[]!?_~^'.split('');

const CharType = {
  Glyph: 'glyph',
  Value: 'value',
};

const CharTypeSoft = 'soft';

// How often a scrambling character may swap to a new glyph
const GLYPH_HOLD_MS = 50;

// Before paint on the client; useEffect during the build's prerender, where layout effects warn
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** How long a slow decode of `text` takes, in seconds */
export function decodeDuration(text) {
  return Math.min(0.6, Math.max(0.45, text.length * 0.03));
}

/** How long a headline decode of `text` takes, in seconds: settled well inside 600 ms */
function shuffleDuration(text) {
  return Math.min(0.55, Math.max(0.35, text.length * 0.04));
}

const escapeChar = value =>
  value === '<' ? '&lt;' : value === '>' ? '&gt;' : value === '&' ? '&amp;' : value;

/** The settled text as the animation draws it: one value span per character */
export const valueMarkup = text =>
  text
    .split('')
    .map(value => `<span class="${styles.value}">${escapeChar(value)}</span>`)
    .join('');

function randomGlyph() {
  return glyphs[Math.floor(Math.random() * glyphs.length)];
}

// Slow mode follows the classic text-scramble technique (Justin Windle's
// TextScramble): every character gets its own window, as a fraction of the
// run, in which it shows a changing glyph before settling. Windows lean
// left to right with some jitter, so the word resolves rather than types.
function makeSchedule(length) {
  return Array.from({ length }, (_, index) => {
    const lean = length > 1 ? index / (length - 1) : 0;
    const start = lean * 0.3 + Math.random() * 0.1;
    const end = Math.min(1, start + 0.35 + lean * 0.2 + Math.random() * 0.15);
    return { start, end };
  });
}

function scramble(content, output, schedule, progress, refresh) {
  return content.map((value, index) => {
    const { start, end } = schedule[index];

    if (value === ' ' || progress >= end) {
      return { type: CharType.Value, value };
    }

    // Not started yet: the real character, so the line is readable from the first paint
    if (progress < start) {
      return { type: CharType.Value, value };
    }

    const previous = output[index];
    // Like the original, a glyph doesn't change on every tick, only some of the time
    const keep = previous?.type === CharTypeSoft && (!refresh || Math.random() > 0.5);
    return { type: CharTypeSoft, value: keep ? previous.value : randomGlyph() };
  });
}

export function shuffle(content, output, position) {
  return content.map((value, index) => {
    if (index < position) {
      return { type: CharType.Value, value };
    }

    if (position % 1 < 0.5) {
      const rand = Math.floor(Math.random() * glyphs.length);
      // A small random drop makes the glyphs look like they trickle down
      const drop = (Math.random() * 0.5 - 0.35).toFixed(2);
      return { type: CharType.Glyph, value: glyphs[rand], drop };
    }

    // The output can be shorter than the text: a late first frame lands past the middle
    // of a character before any glyph was drawn. A throw here would stop framer-motion's
    // frame loop, and with it every animation on the page.
    const previous = output[index];
    return { type: CharType.Glyph, value: previous ? previous.value : randomGlyph() };
  });
}

export const DecoderText = memo(
  ({ text, start = true, delay: startDelay = 0, slow = false, className, ...rest }) => {
    const output = useRef([{ type: CharType.Glyph, value: '' }]);
    const container = useRef();
    const reduceMotion = useReducedMotion();
    // A slow line (the hero) starts out as its real text: it is in the prerendered HTML
    // (the markup below), so it paints with the page, before any JS, and the scramble then
    // plays over it. Only the starting output is set here; the DOM already holds the text.
    useBeforePaint(() => {
      if (!slow || reduceMotion) return;
      output.current = text.split('').map(value => ({ type: CharType.Value, value }));
    }, [slow, reduceMotion, text]);

    useEffect(() => {
      const containerInstance = container.current;
      const content = text.split('');
      let animation;

      const renderOutput = () => {
        const characterMap = output.current.map(item => {
          const style = item.drop ? ` style="--drop:${item.drop}em"` : '';
          return `<span class="${styles[item.type]}"${style}>${escapeChar(item.value)}</span>`;
        });

        containerInstance.innerHTML = characterMap.join('');
      };

      let cancelled = false;
      let tween;

      const startSpring = async () => {
        await delay(startDelay);
        if (cancelled) return;

        if (slow) {
          // A timed tween (not a spring) so the slow decode always finishes
          let lastRefresh = 0;
          const schedule = makeSchedule(content.length);
          tween = animate(0, 1, {
            duration: decodeDuration(text),
            ease: 'linear',
            onUpdate: progress => {
              const now = performance.now();
              const refresh = now - lastRefresh >= GLYPH_HOLD_MS;
              if (refresh) lastRefresh = now;
              output.current = scramble(content, output.current, schedule, progress, refresh);
              renderOutput();
            },
            onComplete: () => {
              output.current = content.map(value => ({ type: CharType.Value, value }));
              renderOutput();
            },
          });
          return;
        }

        // A timed tween (not a spring) so a heading always settles in about half a second
        tween = animate(0, content.length, {
          duration: shuffleDuration(text),
          ease: 'linear',
          onUpdate: position => {
            output.current = shuffle(content, output.current, position);
            renderOutput();
          },
          onComplete: () => {
            output.current = content.map(value => ({ type: CharType.Value, value }));
            renderOutput();
          },
        });
      };

      if (start && !animation && !reduceMotion) {
        startSpring();
      }

      if (reduceMotion) {
        output.current = content.map((value, index) => ({
          type: CharType.Value,
          value: content[index],
        }));
        renderOutput();
      }

      return () => {
        cancelled = true;
        tween?.stop();
      };
    }, [reduceMotion, slow, start, startDelay, text]);

    return (
      <span className={classes(styles.text, className)} {...rest}>
        <VisuallyHidden className={styles.label}>{text}</VisuallyHidden>
        <span
          aria-hidden
          className={styles.content}
          ref={container}
          // The same string on every render, so React never rewrites what the animation drew
          dangerouslySetInnerHTML={slow ? { __html: valueMarkup(text) } : undefined}
        />
      </span>
    );
  }
);
