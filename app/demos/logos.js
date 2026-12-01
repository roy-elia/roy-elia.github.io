// Each demo's app icon, shown beside its name in the demo header
import clipper from '~/assets/logos/clipper.webp';
import iris from '~/assets/logos/iris.webp';
import mais from '~/assets/logos/mais.svg';
import pipeline from '~/assets/logos/pipeline.svg';

// A Mac app icon carries its own margin around the squircle; the web icons fill their square
export const logos = {
  clipper: { src: clipper, mac: true },
  iris: { src: iris, mac: true },
  mais: { src: mais },
  pipeline: { src: pipeline },
};
