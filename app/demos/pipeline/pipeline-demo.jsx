import { real } from '~/media';
// The device frames are Casa's, so the two laptop + phone demos match each other and the
// 3D devices they grow out of
import frames from '../casa/pdp-viewer.module.css';
import { ChannelPage } from './channel-page';
import { CHANNEL } from './channel-data';
import styles from './pipeline-demo.module.css';

const telegram = real['pipeline-telegram'];
const telegramPoster = '/media/pipeline-telegram-real.jpg';

// The laptop shows the channel the pipeline publishes to; the phone plays a screen
// recording of a real approval request from the pipeline's Telegram bot.
// active: false while the demo is still opening (nothing plays or loads until it lands)
export default function PipelineDemo({ active = true }) {
  return (
    <div className={frames.viewer}>
      <div className={frames.stage}>
        <figure className={frames.device} data-frame="laptop">
          <div className={frames.bezel}>
            <div className={`${frames.screen} ${styles.laptopScreen}`} data-frame-screen>
              <ChannelPage active={active} />
            </div>
          </div>
          <div className={frames.base} aria-hidden />
        </figure>
        <figure className={frames.device} data-frame="phone">
          <div className={frames.bezel}>
            <div className={`${frames.screen} ${styles.phoneScreen}`} data-frame-screen>
              {active && telegram ? (
                <video
                  className={styles.telegram}
                  muted
                  playsInline
                  loop
                  autoPlay
                  poster={telegramPoster}
                  aria-label="Screen recording: the pipeline's approval request in Telegram"
                >
                  <source src={telegram.mp4} type="video/mp4" />
                  <source src={telegram.webm} type="video/webm" />
                </video>
              ) : (
                <img className={styles.telegram} src={telegramPoster} alt="" />
              )}
            </div>
          </div>
        </figure>
      </div>
      <div className={frames.caption}>
        <h3 className={frames.name}>Approve in Telegram, publish to YouTube</h3>
        <a className={frames.link} href={CHANNEL.url} target="_blank" rel="noreferrer">
          Open {CHANNEL.handle} ↗
        </a>
      </div>
    </div>
  );
}
