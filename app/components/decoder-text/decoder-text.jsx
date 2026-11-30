import { VisuallyHidden } from '~/components/visually-hidden';
import { animate, useReducedMotion, useSpring } from 'framer-motion';
import { memo, useEffect, useRef } from 'react';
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

/** How long a slow decode of `text` takes, in seconds */
export function decodeDuration(text) {
  return Math.max(0.7, text.length * 0.05);
}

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

    if (progress < start) {
      return { type: CharType.Value, value: '' };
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
    const decoderSpring = useSpring(0, { stiffness: 8, damping: 5 });

    useEffect(() => {
      const containerInstance = container.current;
      const content = text.split('');
      let animation;

      const renderOutput = () => {
        const characterMap = output.current.map(item => {
          const style = item.drop ? ` style="--drop:${item.drop}em"` : '';
          const value = item.value === '<' ? '&lt;' : item.value === '>' ? '&gt;' : item.value === '&' ? '&amp;' : item.value;
          return `<span class="${styles[item.type]}"${style}>${value}</span>`;
        });

        containerInstance.innerHTML = characterMap.join('');
      };

      const unsubscribeSpring = decoderSpring.on('change', value => {
        output.current = shuffle(content, output.current, value);
        renderOutput();
      });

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

        decoderSpring.set(content.length);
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
        unsubscribeSpring?.();
      };
    }, [decoderSpring, reduceMotion, slow, start, startDelay, text]);

    return (
      <span className={classes(styles.text, className)} {...rest}>
        <VisuallyHidden className={styles.label}>{text}</VisuallyHidden>
        <span aria-hidden className={styles.content} ref={container} />
      </span>
    );
  }
);
