import { memo } from 'react';
import type { Companion, Illustration } from '../appearance/appearance';

const Accessory = ({ scene }: { scene: Illustration }) => {
  switch (scene) {
    case 'pine':
      return (
        <g transform="translate(82 32) rotate(-19)">
          <path d="M-11 0q14-22 28-10Q12 5-11 0z" fill="#66a76c" />
          <path d="M-13 2 9-8" stroke="#376145" strokeWidth="1.6" />
          <circle cx="1" cy="0" r="3.3" fill="#d96b41" />
        </g>
      );
    case 'coast':
      return (
        <g transform="rotate(-9 82 24)">
          <path d="M60 19Q83-4 105 19l-4 12H65Z" fill="#fffbe9" />
          <path d="M64 25h38l-1 6H65Z" fill="#306083" />
          <path d="M81 11v9m-5-4q4 8 10 0" fill="none" stroke="#306083" />
          <circle cx="81" cy="11" r="1.7" fill="#eba052" />
        </g>
      );
    case 'sakura':
      return (
        <g transform="translate(64 35)">
          <path fill="#ffadc4" d="M-4-5C-15-12-19 4-8 3c-9 8 7 15 8 5 5 10 17 2 9-5 11 0 7-14-4-8C6-15-8-16-4-5Z" />
          <circle r="3.8" fill="#ffcf58" />
        </g>
      );
    case 'orbit':
      return (
        <g transform="rotate(8 85 26)">
          <path fill="#6152aa" d="M61 29Q81-8 102 8l-10 3 11 18Z" />
          <path d="M58 28h50v6H58z" fill="#8474cf" />
          <path fill="#ffc660" d="M102 3l2 4 5 1-4 3 1 5-4-3-5 3 1-5-4-3 6-1zM80 12l2 5 4 1-4 1-2 5-1-5-4-1 4-1z" stroke="none" />
        </g>
      );
    case 'rain':
      return (
        <g fill="#c75b3e">
          <path d="M70 26q-2-15 24-14t18 14l-5 7-38-4z" />
          <path d="M91 12l3-5" strokeWidth="4" />
          <path fill="#a94930" d="M69 24l41 4-3 6-39-5z" />
        </g>
      );
    case 'whale':
      return (
        <g transform="rotate(-20 82 24)">
          <path d="M64 27Q78 8 104 30L94 34Q80 26 67 33Z" fill="#3c8896" />
          <path d="M75 13q4-6 7 4l2 7 9 1q6 1 0 5l-6 4 1 9-10-7-9 4 2-10-8-7 10-1Z" fill="#f48248" />
          <path stroke="#ffe699" strokeWidth="3" d="M74 29h.1m7 2h.1m-3-6h.1" />
          <g fill="#afefff" stroke="#347184">
            <circle cx="99" cy="15" r="4" />
            <circle cx="93" cy="7" r="2.4" />
          </g>
        </g>
      );
    case 'cloud':
      return (
        <g transform="rotate(11 82 24)">
          <path d="M59 19q23-18 48 0l-5 12H66Z" fill="#cf4432" />
          <path d="M65 27h38l-1 7q-21 9-41 1Z" fill="#394864" />
          <path d="M74 14h18v12H74Z" fill="#fff8db" />
          <path d="M74 14l9 7 9-7" fill="none" strokeWidth="1.4" />
        </g>
      );
    case 'snow':
      return (
        <g transform="rotate(-7 80 32)">
          <path d="M60 30q5-20 24-20t21 20z" fill="#de5454" />
          <path stroke="#ffada1" fill="none" d="M86 11q7 2 9 17M80 11q-6 0-7 14M84 11v16" />
          <rect x="59" y="24" width="48" height="9" rx="4" fill="#fffced" />
          <circle cx="84" cy="9" r="6.6" fill="#fffced" />
        </g>
      );
  }
};

function Eyes({ color = '#473126' }: { color?: string }) {
  return (
    <g stroke={color}>
      <g className="rx-cat-closed" strokeWidth="2.7">
        <path d="M56 63q5 7 11 0m26 0q6 7 11 0" />
      </g>
      <g className="rx-cat-open" stroke="none" fill={color}>
        <ellipse cx="62" cy="62" rx="4.5" ry="6" /><ellipse cx="99" cy="62" rx="4.5" ry="6" />
        <circle cx="63" cy="60" r="1.6" fill="#fff" /><circle cx="100" cy="60" r="1.6" fill="#fff" />
      </g>
    </g>
  );
}

function CreamPaws() {
  return (
    <>
      <path fill="#fff2d6" d="M52 89q1-11 16-6 7 9-6 10-11 1-10-4zm38 0q0-12 13-9 12 4 4 11-17 6-17-2z" />
      <path d="M59 93v-4m5 3v-3m33 3v-4m5 4v-4" strokeWidth="1.2" />
    </>
  );
}

function GingerCat() {
  return (
    <>
      <path fill="#f2a960" d="M86 72q7-36 41-21 20 6 23 30 0 11-14 11H81z" />
      <path fill="#bd6738" stroke="none" d="M119 49q-1 12 6 16l1-13zm12 5q-5 13 5 16l1-11zm11 10q-7 11 2 12l2-6z" />
      <path fill="#ffdfaa" d="M45 55q-2-17 3-32 16 5 21 13 13-4 24 0 9-11 20-13 6 12 3 33 8 11 0 22-9 11-38 10-41-1-39-22 0-6 6-11Z" />
      <path stroke="none" fill="#ef9a54" d="M45 54q-2-16 4-30 15 6 20 13 12-4 24 0 8-9 19-13 5 13 3 31-8-7-13-6-1 12-12 9-9-1-12-10-7 11-20 7l1-7z" />
      <path stroke="none" fill="#d87860" d="M50 46l1-15 12 10zm50-6 10-10 1 16z" />
      <path fill="#fff2d6" stroke="none" d="M70 69q11-26 23 0 12 1 14 13-23 10-52 0 4-13 15-13z" />
      <path stroke="#d47443" strokeWidth="4.4" d="M74 38l1 5m7-5 1 5m7-5v4" />
      <Eyes />
      <path fill="#bb6356" strokeWidth="1.2" d="M77 66h7l-3.5 4z" />
      <path d="M75 72q3 3 5-2 3 5 6 2m-35-3-17-3m16 7-17 2m78-6 15-3m-14 7 14 2" strokeWidth="1.45" />
      <path d="M56 71h4m41 0h4" stroke="#f19a7a" strokeWidth="4" />
      <CreamPaws />
    </>
  );
}

function RedPanda() {
  return (
    <>
      <g className="rx-panda-tail">
        <path fill="#b44b2d" d="M128 82q24 6 20-16c-5-19-27-32-7-40 20-6 34 30 22 51-7 13-17 17-34 14Z" />
        <path stroke="#71372c" fill="none" strokeWidth="6" d="M139 42q9-10 17-7m-10 21q11-9 17-5m-12 18q7-4 12-2m-18 15 5 4" />
        <path d="M136 34q-1-8 9-7l7 3z" fill="#fff0c0" stroke="none" />
      </g>
      <path d="M85 74q12-34 41-20 18 9 20 31-1 6-11 6H83Z" fill="#a74425" />
      <path d="M124 63q20 1 19 23 0 6-10 6H107Z" fill="#613932" />
      <path d="M49 57Q32 40 41 23q16-6 28 15 13-3 23 0 13-21 28-14 7 18-9 34Z" fill="#ffeac5" />
      <path d="M50 47q-8-9-5-19 11 2 16 13m39-1q6-10 16-11 0 10-6 17" fill="#64322a" stroke="none" />
      <path d="M46 49q10-18 34-18t34 19l9 10-6 1 5 7-6 1 3 5q-7 13-36 16-32 1-42-14l4-3-8-3 6-6-6-1Z" fill="#c95926" />
      <path stroke="none" fill="#fff0d3" d="M43 60q6 0 12-8 8-10 16 2-18 10-17 25-7-2-12-8l6-3-7-3zm74 0q-6 0-12-8-8-10-16 2 18 10 17 25 7-2 12-8l-6-3 7-3zM59 80q3-13 11-12 11-13 20 1 9 0 13 12-22 15-44-1Z" />
      <path d="M63 57q-9 5-11 15l10 7 10-21zm34-1q10 4 10 16l-8 5-11-19z" stroke="none" fill="#914025" />
      <Eyes color="#331d22" />
      <path fill="#412627" d="M75 69q5-4 11 0l-5 4Z" />
      <path d="M74 75q4 4 7-2 3 6 6 2" />
      <path d="M52 88q3-12 16-6 8 11-4 13-14 0-12-7Zm40 0q0-11 13-7 11 5 2 12-18 5-15-5Z" fill="#613932" />
      <path d="M57 92v-4m6 5v-4m35 3v-3m5 3v-4" stroke="#f4c298" strokeWidth="1.3"/>
    </>
  );
}

function Rabbit() {
  return (
    <>
      <path d="M140 77c-4-6 4-15 10-11 6-4 12 3 9 8 6 3 2 13-3 12-4 7-12 4-12 0Z" fill="#fff8ec" />
      <path d="M78 70q21-37 54-15 20 13 13 31-3 6-18 6H81Z" fill="#ffedd1" />
      <ellipse cx="128" cy="71" rx="10" ry="8" fill="#e4ba8c" stroke="none"/>
      <path d="M116 88q6-10 16-7t-1 10h-13" fill="#fff9ed" />
      <path fill="#fff8ed" d="M42 63Q42 30 82 30t38 33q3 25-38 26-44 0-40-26Z" />
      <g className="rx-bunny-ear">
        <path d="M65 35q-8-8-24 4C20 54 23 82 34 83c17 3 14-26 29-40" fill="#ebbd94" />
        <path d="M47 47q-13 12-13 27 4-14 17-21" fill="#e79689" stroke="none" />
      </g>
      <path fill="#ebbd94" d="M96 35q13-10 26 7 19 22 5 39-11 9-16-5-4-20-14-32" />
      <path fill="#e79689" d="M114 46q12 8 10 28-5-19-14-22" stroke="none" />
      <path stroke="none" fill="#ffb9af" d="M54 70a6 4 0 1 0 12 0 6 4 0 1 0-12 0m40 0a6 4 0 1 0 12 0 6 4 0 1 0-12 0" />
      <Eyes />
      <path fill="#e59a81" d="M77 66q4-3 8 0l-4 4Z"/>
      <path d="M74 72q4 5 7-2 2 6 7 2"/>
      <CreamPaws />
    </>
  );
}

function Penguin() {
  return (
    <g stroke="#2b3845">
      <path d="M105 87q16-20 34-12 16 7 16 15l-50 1Z" fill="#f5a342" />
      <path d="M45 65Q45 28 82 28q17 0 29 15 34 3 36 35-6 14-43 14H62Q42 90 45 65Z" fill="#3d556e"/>
      <path d="M49 67C49 40 76 39 81 54c7-15 32-11 32 12 0 12 7 18 16 19q-7 6-44 5-38 0-36-23Z" fill="#fff6df" stroke="none" />
      <path d="M53 70h7m41 0h7" stroke="#f6b48e" strokeWidth="5" />
      <Eyes color="#273646" />
      <path fill="#ffb344" d="M72 69q10-12 18 0l-9 5z"/>
      <path d="M45 66C39 83 26 83 33 88q15 8 24-8" fill="#3d556e" />
      <g className="rx-penguin-wing">
        <path d="M119 66q-1 14-21 20c-11 4-3 12 11 9 12-2 24-10 23-22" fill="#344d67" />
        <path d="M102 90q16-5 20-13" stroke="#6588a1" />
      </g>
      <path d="M61 85q14 5 26 1" stroke="#f3cb80" strokeWidth="4"/>
    </g>
  );
}

const portraits = { cat: GingerCat, panda: RedPanda, rabbit: Rabbit, penguin: Penguin };

export const ReadingCompanion = memo(function ReadingCompanion({ scene, friend }: {
  scene: Illustration;
  friend: Companion;
}) {
  const Portrait = portraits[friend];
  return (
    <svg data-companion={friend} viewBox="0 0 220 128" fill="none" stroke="#51382e" strokeLinejoin="round" strokeLinecap="round" strokeWidth="1.8" aria-hidden="true">
      <ellipse cx="110" cy="118" rx="94" ry="5" fill="var(--pq-text)" opacity=".11" stroke="none" />
      {friend === 'cat' && (
        <g className="rx-cat-tail">
          <path fill="#ec9953" d="M135 87q23-1 19-23c-4-23 18-24 16-5-1 15-12 5-9 14 4 16-9 23-21 22Z" />
          <path stroke="#b65f34" strokeWidth="4.5" d="M156 62l8 2m-9 8 4 1m-5 8 5 3" />
        </g>
      )}
      <path fill="#fff4cf" d="M36 95h108v20H36z" />
      <path fill="var(--rx-accent, var(--pq-accent))" d="M34 104h119q9 8 0 14H34v-3h95q-3-4 0-8H34z" />
      <path fill="#e38545" d="M45 91h103v4H71q-3 3 0 6h77v3H45q-9-6 0-13Z" />
      <path stroke="#c9a16a" strokeWidth="1.2" d="M80 98h49m-91 13h47m9 0h30" />
      <path fill="#c84839" d="M111 97h8v13l-4-3-4 3z" strokeWidth="1.1" />
      <Portrait />
      <Accessory scene={scene} />
      <path fill="#fff1ce" d="M184 93c18-8 20 16 0 16v-5c10 0 10-11 0-6Z" />
      <path fill="var(--rx-accent, var(--pq-accent))" d="M158 87h29l-3 25q-10 8-23 0Z" />
      <ellipse fill="#8e502d" cx="172.5" cy="87" rx="14.5" ry="3.3" stroke="#ffe6bc" strokeWidth="3" />
      <path d="M172 107q-10-9-5-10 3-2 5 2 4-6 7-1 2 3-7 9Z" fill="#ffde9b" stroke="none" />
      <path className="rx-cup-steam" d="M169 78c-9-10 12-12 4-20m5 20c-5-6 9-7 2-15" stroke="var(--pq-text-faint)" strokeWidth="2.4" opacity=".7" />
      <path className="rx-cat-heart" fill="#df6b54" d="M29 51Q5 30 18 27q7-1 10 7 7-10 12-2 2 6-11 19z" stroke="none" />
    </svg>
  );
});
