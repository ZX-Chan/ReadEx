import type { Illustration } from './appearance';

function PaperBoat() {
  return (
    <g className="rx-paper-boat">
      <g transform="translate(176 260)">
        <ellipse cx="2" cy="17" rx="44" ry="2.5" fill="#164d58" opacity=".53" />
        <path d="M-56 19h19m-21 6h32m37-4h39m-48 6h27" fill="none" stroke="#ffeec2" strokeWidth="2" />
        <path d="M-36-2l28 6 17-23L19 4l22-8-18 19h-42z" fill="#fff4ce" />
        <path d="M9-19l-5 29L-8 4zm32 15L23 15H-19z" fill="#f1ac55" />
        <path d="M-36-2l30 12-13 5zM4 10l15-6L9-19z" fill="#e7864a" />
        <path d="M14 10l15-6" stroke="#fff9d4" strokeWidth="2" />
      </g>
    </g>
  );
}

function Dolphin() {
  return (
    <g transform="translate(175 202)">
      <g className="rx-dolphin">
        <path fill="#143450" d="M-35 19q6-27 27-33l-9-9q15-1 22 8 19 0 24 12l11 5q-2 4-13 3Q13-1 5 2q-4 11-14 14l2-11q-15 5-23 16l-9 12-1-11-12-8z" />
        <path fill="#79cadb" d="M-29 13Q-6-22 22-7q-32-7-51 20z" />
        <path fill="#e0fbf7" d="M-30 21Q-7-5 18 0q9 5 19 4-3 2-10 1-13-5-22-3l-7 6v-7Q-14 5-30 21z" />
        <circle r="1.7" cx="21" cy="-3" fill="#fdf1bd" />
      </g>
      <g className="rx-spray" fill="#c0f5f5">
        <path d="M-117 46q23-6 6-21 23 7 19 16 8-20 25-19-15 9-15 18l26 5zM65 45q22-6 12-20 16 5 17 15 6-17 28-18-20 11-17 20l33 5z" />
        <path d="M-139 51h57l-4 2h-54zm209 1h54l-11 2H75z" />
        <circle cx="-117" cy="18" r="2" /><circle cx="-90" cy="15" r="3" />
        <circle cx="95" cy="19" r="2.5" /><circle cx="121" cy="12" r="2" />
      </g>
    </g>
  );
}

function Hanami() {
  return Array.from({ length: 33 }, (_, index) => (
    <g key={index} transform={`translate(${(index * 233 + 65) % 900} ${(index * 79 + 38) % 300})`}>
      <g className="rx-bloom" style={{ animationDelay: -(index * 91 % 3100) + 'ms' }}>
        <path fill={['#fff5e9', '#fba4b9', '#ea6f86'][index % 3]}
          transform={`rotate(${index * 37}) scale(${.45 + index % 6 / 6})`}
          d="M-11 -5Q0 -12 9 3L5 2l2 4Q-4 8-11-5z" />
      </g>
    </g>
  ));
}

function Meteors() {
  return (
    <>
      {[[65,57],[215,105],[295,30],[532,72],[700,44],[725,128],[800,70]].map(([x,y], index) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${.65 + (index % 3) / 4})`}>
          <g className="rx-wish" style={{ animationDelay: (index * 373 % 2100) + 'ms' }}>
            <path fill="#fff7eb" opacity=".77" d="M0 0L128-72 3 2z" />
            <path fill="#ffec9a" d="M0 -10l2 8 8 2-8 2-2 8-2-8-8-2 8-2z" />
            <circle r="2.5" fill="white" />
          </g>
        </g>
      ))}
    </>
  );
}

function Umbrella() {
  return (
    <g className="rx-stroll">
      <g transform="translate(266 237)">
        <ellipse fill="#382130" opacity=".5" cy="18" rx="41" ry="4" />
        <path stroke="#312032" strokeLinecap="round" strokeWidth="7" d="M-8 8q-31 9-37-9" fill="none" />
        <path fill="#312032" d="M-25 11Q-21-10-4-9l-1-15 8 6h8l9-6-1 14q2 10-9 12l-1 14H4L1 8h-17l-4 8h-7z" />
        <path fill="#f9b35b" d="M-5-5l14 4-6 5-13-3z" />
        <circle fill="#fff9be" cx="7" cy="-11" r="1.8" /><circle fill="#fff9be" cx="15" cy="-11" r="1.8" />
        <g transform="rotate(-9)" className="rx-parasol">
          <path d="M0-66V-9q0 8 8 7" strokeWidth="3" stroke="#513141" fill="none" />
          <path fill="#ffb72c" d="M-49-33Q-38-66 0-64 42-65 49-33q-14-7-25 0-24-9-48 0-13-7-25 0z" />
          <path fill="#ffe383" d="M-24-33Q-20-61 0-64q15 4 24 31-24-9-48 0" />
          <path fill="#de701e" d="M-49-33Q-38-66 0-64q-31 5-42 28z" />
          <path d="M-19-46q3-8 10-11" fill="none" stroke="#fff7cb" strokeWidth="3" strokeLinecap="round" />
        </g>
        <path fill="#ffd563" opacity=".59" d="M-36 28h65l-14 2h-49zm12 5h41l-10 3h-30zM-7 40h30l-11 2H-4z" />
      </g>
    </g>
  );
}

function Balloon() {
  return (
    <g className="rx-aerostat">
      <g transform="translate(136 78)">
        <path d="M-12 30l6 16H6l6-16" strokeWidth="2" stroke="#54394e" fill="none" />
        <path fill="#df4f39" d="M-11 34C-21 21-36 11-36-8a36 35 0 0 1 72 0C36 11 21 21 11 34z" />
        <path fill="#ffdc77" d="M-11 34C-17 19-25 8-25-10q0-28 25-33 25 5 25 33 0 20-14 44z" />
        <path fill="#fff6d4" d="M-4 34Q-17-24 0-43 17-24 4 34z" />
        <path fill="#714638" d="M-8 43H8L6 54H-6z" />
        <path fill="#ffd15f" d="M-7 45H7v3H-7z" />
      </g>
    </g>
  );
}

function Jellyfish() {
  return (
    <g className="rx-jellyfish">
      {[[205, 162, 1], [263, 192, .67], [176, 127, .43]].map(([x, y, size]) => (
        <g key={x} transform={'translate(' + x + ' ' + y + ') scale(' + size + ')'}>
          <g fill="none" stroke="#fff5e8" strokeLinecap="round" strokeWidth="2.8">
            <path d="M-13 3c-9 22 13 22-3 42m16-41c0 11-13 18 3 29t-2 28M15 4c11 10-9 27 6 37" />
            <path d="M-5 4c-11 20 19 25 1 41M11 6q-10 21 3 43" stroke="#fc91cb" />
            <circle cx="23" cy="-36" r="4" /><circle cx="35" cy="-29" r="2" />
          </g>
          <g className="rx-medusa">
            <path d="M-28 3a28 30 0 0 1 56 0q-6 13-14 2Q8 18 0 5q-7 14-15 0-5 10-13-2Z"
              fill="#fa89bf" fillOpacity=".84" stroke="#ffefdc" strokeWidth="2.5" />
            <path fill="#ffe1ff" d="M-20-6q3-13 17-15-7 4-11 14Zm23 3q6-12-1-20 13 11 8 20Z" />
            <path fill="none" stroke="#ed5589" strokeWidth="3" strokeLinecap="round" d="M-19-1h1m11-2h1M5 0h1m11-6h1" />
          </g>
        </g>
      ))}
    </g>
  );
}

function PaperPlane() {
  return (
    <>
      <path className="rx-airmail-trail" fill="none" stroke="#8e4357" strokeWidth="4" opacity=".62"
        strokeDasharray="8 6" d="M26 271C117 320 254 202 202 181S180 265 330 193" />
      <path className="rx-airmail-trail" fill="none" stroke="#fff7db" strokeWidth="2"
        strokeDasharray="8 6" d="M26 270C117 319 254 201 202 180S180 264 330 192" />
      <g className="rx-letter-flight">
        <g transform="translate(363 179) rotate(-20)" stroke="#713552" strokeWidth="2.3" strokeLinejoin="round">
          <path fill="#fff7dc" d="M-43-26L53 0l-87 21 11-22Z" />
          <path fill="#eb6352" d="M-23-1L53 0l-79 6-7 15Z" />
          <path fill="#c34035" d="M-26 6l11 4-18 11Z" />
          <path fill="none" stroke="#ef7054" d="M-24-13l25 5m-19-6 12 2" />
        </g>
      </g>
    </>
  );
}

const details = {
  pine: PaperBoat, coast: Dolphin, sakura: Hanami, orbit: Meteors, rain: Umbrella, snow: Balloon,
  whale: Jellyfish, cloud: PaperPlane,
};

export function SceneMoment({ scene }: { scene: Illustration }) {
  const Detail = details[scene];
  return (
    <svg className="rx-moment" viewBox="0 0 900 300" preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true" focusable="false">
      <Detail />
    </svg>
  );
}
