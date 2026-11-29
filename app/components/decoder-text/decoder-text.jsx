import { VisuallyHidden } from '~/components/visually-hidden';
import { animate, useReducedMotion, useSpring } from 'framer-motion';
import { memo, useEffect, useRef } from 'react';
import { delay } from '~/utils/delay';
import { classes } from '~/utils/style';
import styles from './decoder-text.module.css';

// Numbers and symbols that trickle into place before resolving to the real text
const glyphs = '0123456789#$%&@*+=/\<>{}[]!?_~^'.split('');

const CharType = {
  Glyph: 'glyph',
  Value: 'value',
};

function shuffle(content, output, position) {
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

    return { type: CharType.Glyph, value: output[index].value };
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
          tween = animate(0, content.length, {
            duration: Math.max(2.6, content.length * 0.18),
            ease: [0.25, 0.6, 0.35, 1],
            onUpdate: value => {
              output.current = shuffle(content, output.current, value);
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
