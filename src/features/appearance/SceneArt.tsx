import { memo, useEffect, useId, useRef } from 'react';
import type { Scene } from './appearance';
import { PineLake } from './scenes/PineLake';
import { CapeLight } from './scenes/CapeLight';
import { BlossomLine } from './scenes/BlossomLine';
import { Stargazer } from './scenes/Stargazer';
import { RainyBooks } from './scenes/RainyBooks';
import { Snowbound } from './scenes/Snowbound';
import { WhaleRoom } from './scenes/WhaleRoom';
import { CloudPost } from './scenes/CloudPost';
import './sceneArt.css';

const landscapes = {
  pine: PineLake, coast: CapeLight, sakura: BlossomLine, orbit: Stargazer, rain: RainyBooks, snow: Snowbound,
  whale: WhaleRoom, cloud: CloudPost,
};

interface SceneArtProps {
  scene: Scene;
  night: boolean;
  animated?: boolean;
  crop?: boolean;
  center?: number;
}

// All paint server IDs must be unique. The same panorama can occur in the
// library, settings thumbnails and several reader tabs at once.
export const SceneArt = memo(function SceneArt({ scene, night, animated = false, crop = false, center }: SceneArtProps) {
  const id = 'landscape' + useId().replace(/:/g, '');
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!animated || !svg) return;
    const observer = new IntersectionObserver(([entry]) => {
      svg.dataset.visible = String(entry.isIntersecting);
    });
    observer.observe(svg);
    return () => {
      observer.disconnect();
      delete svg.dataset.visible;
    };
  }, [animated, scene]);
  if (scene === 'classic') return null;
  const Landscape = landscapes[scene];
  const centered = scene === 'whale' || scene === 'cloud';
  const frame = centered ? '144 0 704 300' : '196 0 704 300';
  return (
    <svg ref={ref} className="rx-scene-art" viewBox={center != null ? (center - 150) + ' 0 300 300' : crop ? frame : '0 0 900 300'}
      preserveAspectRatio={center != null ? 'xMidYMax slice' : crop || centered ? 'xMidYMid slice' : 'xMaxYMid slice'} aria-hidden="true" focusable="false">
      <Landscape id={id} night={night} />
    </svg>
  );
});
