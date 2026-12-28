// Small, deterministic SVG primitives shared by the panoramas. Avoid
// bitmap downloads, repeated canvas paints and random changes on re-render.
export interface LandscapeProps {
  night: boolean;
  id: string;
}

function noise(index: number) {
  const t = Math.sin(index * 31.13 + 0.71) * 1537.13;
  return t - Math.floor(t);
}

export function Gradient({ id, colors, horizontal = false }: {
  id: string; colors: string[]; horizontal?: boolean;
}) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={horizontal ? '1' : '0'} y2={horizontal ? '0' : '1'}>
      {colors.map((color, index) => <stop key={index} offset={index / (colors.length - 1)} stopColor={color} />)}
    </linearGradient>
  );
}

function makeStars() {
  const stars = ['', ''];
  for (let i = 0; i < 114; i++) {
    const x = Math.floor(noise(i) * 918);
    const y = Math.floor(noise(i + 342) * 157);
    stars[i % 2] += 'M' + x + ' ' + y + (i % 12 ? 'h.4' : 'v6m-3 -3h6');
  }
  return stars;
}

const [still, glint] = makeStars();

export function Sky({ id, night, colors, glow, x, y, r = 34, sun = '#fff4c4', hideDisc = false }: LandscapeProps & {
  colors: string[]; glow: string; x: number; y: number; r?: number; sun?: string; hideDisc?: boolean;
}) {
  return (
    <>
      <defs>
        <Gradient id={id + 'sky'} colors={colors} />
        <radialGradient id={id + 'sun'}>
          <stop stopColor={glow} stopOpacity=".92" />
          <stop offset=".42" stopColor={glow} stopOpacity=".48" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </radialGradient>
      </defs>
      <path fill={`url(#${id}sky)`} d="M0 0H900V300H0z" />
      {night && <g stroke="#fdf8da" strokeWidth="1.7" strokeLinecap="round" fill="none">
        <path d={still} opacity=".7" />
        <path d={glint} className="rx-twinkle" />
      </g>}
      <circle cx={x} cy={y} r={r * 4.1} fill={`url(#${id}sun)`} />
      {!hideDisc && (night ? (
        <g transform={`translate(${x} ${y}) scale(${r / 32})`}>
          <circle r="30" fill="#fff8d4" />
          <path d="M-12 -27a30 30 0 0 1 18 56A25 25 0 0 0-12 -27" fill="#e2d8b6" opacity=".65" />
          <circle cx="-16" cy="-6" r="4" fill="#e2d8b6" opacity=".45" />
          <circle cx="-7" cy="-13" r="2" fill="#e2d8b6" opacity=".6" />
        </g>
      ) : <circle cx={x} cy={y} r={r} fill={sun} />)}
    </>
  );
}

export function Birds({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <path transform={`translate(${x} ${y})`} d="M0 0q8-3 13 4q4-10 15-9m17 27q5-2 8 2q4-6 10-5m-96 2q6-1 10 4q3-6 9-5"
      stroke={color} strokeWidth="2.4" strokeLinecap="round" fill="none" />
  );
}

export function Clouds({ color = '#fff6dc', opacity = .65 }: { color?: string; opacity?: number }) {
  return (
    <g fill={color} opacity={opacity} className="rx-cloud-drift">
      <path d="M34 73h259c-5-6-26-8-35-8-14-10-33-12-50-7-24-30-72-20-79-5-9-2-32 2-37 10-26 1-48 4-58 10Zm131 10h168q-23-7-71-5h-54z" />
      <path d="M607 48h273c-21-7-59-5-68-9-15-11-29-11-42-10-24-17-45-14-60-4-14 1-24 8-27 13-32 1-57 4-76 10Zm-33 9h145l-26-4h-72z" />
    </g>
  );
}

// One jagged outline per treeline keeps the thumbnails lightweight.
function conifer(x: number, y: number, height: number, width: number) {
  const p = (a: number, b: number) => Math.round(x + width * a) + ' ' + Math.round(y - height * b);
  return 'M' + p(0, 1) + 'L' + [
    [-.45, .64], [-.24, .68], [-.72, .4], [-.44, .45], [-1, .12], [-.07, .16], [-.07, 0],
    [.07, 0], [.07, .16], [.92, .1], [.46, .43], [.72, .39], [.25, .67], [.48, .63],
  ].map(([a, b]) => p(a, b)).join(' ') + 'z';
}

export function Pines({ start, end, y, slope = 0, base, count, color }: {
  start: number; end: number; y: number; slope?: number; base: number; count: number; color: string;
}) {
  let d = '';
  for (let i = 0; i < count; i++) {
    const t = (i + noise(start + i) * .55) / count;
    const height = base * (.42 + .72 * noise(i * 7 + end));
    d += conifer(start + t * (end - start), y + t * slope + noise(i) * 5, height, height * (.18 + noise(i) * .08));
  }
  return <path fill={color} d={d} />;
}

export function Fir({ x, y, height, color, snow }: {
  x: number; y: number; height: number; color: string; snow?: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${height / 100})`} fill={color}>
      <path d="M-1.6 0l.8-74h1.6L2 0zM0-100l-4 15-6 9 4-1-8 11 5-1-8 11 8-2-11 14 8-2-5 7 3-.5-9 10.5 10-2-8 9 4-.5-11 10.5 14-3 5 1 9-3 13 3 3-.5 11 2.5-10-10 5 1-10-12 11 4-11-16 7 1-10-14 8 3-11-15 8 4-6-10 3 1-6-12z" />
      {snow && <path fill={snow} d="M0-100l-4 15-6 9 4-1-8 11 4-1-7 11 7-2 7-7 7 2-6-10 9 2-5-9zM-9-58l-11 14 8-2-5 7 15-7 12 3-11-13-2 4zM-12-34l-11 5 10-2-8 9 4-.5-11 10.5 14-3 11-8 14 5-13-13-5 2z" />}
    </g>
  );
}

const streaks = Array.from({ length: 65 }, (_, i) => {
  const x = Math.round(noise(i) * 900);
  const y = Math.round(noise(i * 9) * 85);
  return 'M' + x + ' ' + y + 'h' + (4 + Math.round(noise(i * 3) * 54));
}).join('');

export function Reflections({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(0 ${y})`} fill={color}>
      <path d={streaks} stroke={color} strokeWidth="1.3" strokeLinecap="round" opacity=".25" />
      <g className="rx-reflections">
        <path transform={`translate(${x} 0)`} opacity=".9" d="M-50 0h94l-31 4h-32zM-35 9l77-2-22 4h-68zm24 6h42l-30 4h-26zM-47 25l68-2-33 4h-45zm45 3h45l-8 2h-54zm-43 10h63l-40 3h-41zM-7 46l67-3-20 4h-57zm-30 8 50-1-36 4h-31zM5 69h49L7 71h-27zm-24 9h47l-16 3h-58z" />
      </g>
    </g>
  );
}
