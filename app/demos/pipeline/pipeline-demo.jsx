import { useState } from 'react';
// The device frames are Casa's, so the two laptop + phone demos match each other and the
// 3D devices they grow out of
import frames from '../casa/pdp-viewer.module.css';
import { ChannelPage } from './channel-page';
import { CHANNEL } from './channel-data';
import { PipelineStages } from './pipeline-stages';
import { TelegramChat } from './telegram-chat';
import styles from './pipeline-demo.module.css';

// The phone holds the pipeline's Telegram review; approving it publishes the Short, and
// the laptop's channel page shows it arrive.
// active: false while the demo is still opening (nothing plays or loads until it lands)
export default function PipelineDemo({ active = true }) {
  // { id, key }: the Short the phone just published; key restarts the laptop's pop-up
  const [published, setPublished] = useState(null);
  // The phone reviews Shorts by itself until the visitor touches either device; from then
  // on every tap is theirs
  const [autoplay, setAutoplay] = useState(true);
  const takeOver = () => setAutoplay(false);
  // Where the phone's review stands, for the stage row
  const [progress, setProgress] = useState({ phase: 'review', step: -1, reason: null });

  return (
    <div
      className={frames.viewer}
      onPointerDownCapture={takeOver}
      onKeyDownCapture={takeOver}
      onWheelCapture={takeOver}
    >
      <PipelineStages progress={progress} />
      <div className={frames.stage}>
        <figure className={frames.device} data-frame="laptop">
          <div className={frames.bezel}>
            <div className={`${frames.screen} ${styles.laptopScreen}`} data-frame-screen>
              <ChannelPage active={active} published={published} />
            </div>
          </div>
          <div className={frames.base} aria-hidden />
        </figure>
        <figure className={frames.device} data-frame="phone">
          <div className={frames.bezel}>
            <div className={`${frames.screen} ${styles.phoneScreen}`} data-frame-screen>
              <TelegramChat
                active={active}
                autoplay={autoplay}
                onPublished={id => setPublished({ id, key: Date.now() })}
                onReset={() => setPublished(null)}
                onProgress={setProgress}
              />
            </div>
          </div>
        </figure>
      </div>
      <div className={frames.caption}>
        <h3 className={frames.name}>Approve in Telegram, publish to YouTube</h3>
        <a className={frames.cta} href={CHANNEL.url} target="_blank" rel="noreferrer">
          Open {CHANNEL.handle} ↗
        </a>
      </div>
    </div>
  );
}
