import { Clouds, Fir, Gradient, Pines, Sky, type LandscapeProps } from './sceneElements';

const flakes = Array.from({ length: 95 }, (_, i) =>
  'M' + (i * 239 % 950) + ' ' + ((i * 123 + i * i * 3) % 399 - 80) + 'h.3').join('');

export function Snowbound({ night, id }: LandscapeProps) {
  const ridge = night ? '#39527c' : '#7494b8';
  const snow = night ? '#aacfe8' : '#fffdf6';
  const mid = night ? '#1c3358' : '#446889';
  const ink = night ? '#0c1c38' : '#20445e';
  return (
    <>
      <Sky id={id} night={night} x={274} y={77} r={night ? 26 : 43}
        colors={night ? ['#081938', '#264989', '#28b9be'] : ['#81c3ec', '#f5dcdc', '#d5f1f9']}
        glow={night ? '#69a4be' : '#fff0ac'} />
      {night ? (
        <>
          <defs>
            <Gradient id={id + 'aurora'} colors={['#6986e100', '#54ebde9d', '#7affd9ed']} />
          </defs>
          <path className="rx-aurora" fill={`url(#${id}aurora)`} d="M11 130Q331 108 502 58c79-23 165-1 277-107H590L282-17z" />
          <path fill={`url(#${id}aurora)`} opacity=".6" d="M193 154q174-75 409-80Q727 66 837-59L552-6Z" />
        </>
      ) : <Clouds opacity={.8} />}
      <path fill={ridge} d="M0 192l62-45 79-44 28-21 60 47 20-3 50 37 54-35 16-24 24-10 37-50 61 79 23-13 43 34 85 42 46-41 39 7 46-40 75-61 52 43v170H0z" />
      <path fill={snow} d="M0 192l144-91 25-19 60 47-46-18-3 18-20-21-34 42 3-24zm261-9 91-56 17-23 24-10 37-50 61 79-45-33-14-18 4 29 33 41-47-30-34 36 14-39-31 22-3-6-23 28zm426-37 40 6 46-40 75-61 52 43-51-17-13 28-3-14-57 54 3-14-61 57Z" />
      <path fill={mid} d="M0 217l87-63 55 19 62-20 66 59 48-19 23 5 93-43 158 58 96-53 60-5 48-44 104-13v202H0z" />
      <path fill={snow} d="M0 247q126-79 232-38t174 22q48-20 105 5 64 14 191-44l198-48v156H0z" />
      <path fill={night ? '#719abd' : '#b9d9ed'} d="M280 239q158-30 203 3l98 8-128 33zm129 61 195-59 60-22 16-26 67-16-40 44zM0 265l97-33 73-16-45 48 167 36H0z" />
      <Pines start={54} end={338} y={183} slope={50} count={54} base={48} color={mid} />
      <Pines start={586} end={900} y={247} slope={-132} count={58} base={57} color={mid} />
      <path stroke={ink} strokeWidth="3.5" d="M0 185L900 18M0 200L900 33" />
      <path stroke={ink} strokeWidth="5" fill="none" d="M277 115l-22 121m22-121 20 126m-56-98 66-13m-48 85 29-39m3 41-22-35" />
      <g className="rx-gondola">
        <path fill="none" stroke={ink} strokeWidth="6" strokeLinejoin="round" d="M586 65l29-6m-14 4 3 21-17 19v11" />
        <circle fill={ink} cx="589" cy="72" r="7" /><circle fill={ink} cx="613" cy="68" r="7" />
        <path fill={ink} d="M554 103h66l10 12h-86z" />
        <path fill={night ? '#c22b3a' : '#d93d3b'} d="M547 110h78q13 9 19 45t-15 47h-83q-21-8-16-46t17-46Z" />
        <path fill="#fa6c46" d="M547 110h66l-2 9h-72zm-13 65h109l-4 10H535Z" />
        <path fill={night ? '#ffd47e' : '#1b405e'} d="M549 124h18v39h-30q3-26 12-39zm24 0h27v39h-27zm33 0h18q10 19 12 39h-30z" />
        <path fill={night ? '#fff1a7' : '#6595b3'} d="M537 163l21-39h9v4l-16 35zm36-15 13-24h7l-20 35zm34-16 4-8h9l-13 23z" />
        <path stroke="#fff9dd" strokeWidth="4.5" d="M530 172h112" />
        <path fill={ink} d="M549 203h76v5h-76z" />
      </g>
      <Fir x={773} y={261} height={158} color={mid} snow={snow} />
      <Fir x={821} y={275} height={166} color={ink} snow={snow} />
      <Fir x={873} y={261} height={258} color={ink} snow={snow} />
      <Fir x={697} y={284} height={94} color={mid} snow={snow} />
      <Fir x={336} y={283} height={67} color={mid} snow={snow} />
      <Fir x={284} y={297} height={102} color={ink} snow={snow} />
      <path fill={snow} d="M0 245q232-12 420 55H0zm465 55q146-41 190-34t136-16q70-18 109-11v61z" />
      <path fill={night ? '#76a3c8' : '#b1cfe7'} d="M491 300q141-21 187-19 67 2 129-15l93-16v50z" />
      <path fill="#fff" d="M573 289l55-10 41 3z" />
      <path d={flakes} className="rx-flakes" stroke="#fff" strokeWidth="4.8" opacity=".82" strokeLinecap="round" />
    </>
  );
}
