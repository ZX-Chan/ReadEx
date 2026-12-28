import { Birds, Clouds, Fir, Gradient, Pines, Reflections, Sky, type LandscapeProps } from './sceneElements';

export function PineLake({ night, id }: LandscapeProps) {
  const ridge = night ? '#24465a' : '#73a09a';
  const grove = night ? '#112f3f' : '#29665e';
  const bank = night ? '#0c2430' : '#204b46';
  const ink = night ? '#081d28' : '#143e3b';
  const trim = night ? '#db9162' : '#ffdcab';
  const roof = night ? '#873d2e' : '#bc5030';
  return (
    <>
      <Sky id={id} night={night} x={450} y={85} r={night ? 32 : 50}
        colors={night ? ['#0d2039', '#31586a', '#9ec7b8'] : ['#91c9cc', '#ffebc6', '#f0bd8e']}
        glow={night ? '#7694a5' : '#ffcc77'} sun="#fff7cc" />
      <defs>
        <Gradient id={id + 'lake'} colors={night ? ['#426272', '#133947'] : ['#b1d3c1', '#559e9c']} />
        <Gradient id={id + 'light'} colors={night ? ['#ff9a4c', '#ffdd81'] : ['#97c2b1', '#ffe2a3']} />
      </defs>
      <Clouds opacity={night ? .09 : .45} />
      <path fill={night ? '#385873' : '#98bab1'} d="M0 76Q130 19 213 67t92 30l50-17 39 16 27 2 38 23q38-3 72-24l31-9 46-26 50 20 28-2 55 18 69-31 90 11v146H0z" />
      <path fill={ridge} d="M0 127Q130 64 264 112l78 17q64 8 82 29l84-18 66-34 45-9 64-37 46 17 33-12 65-30 73 8v180H0z" />
      <path fill={night ? '#466778' : '#e3e6c8'} opacity=".8" d="M162 195q90-59 223-39l82-8q75-18 168-13-73 6-113 18l-46 11 103-7q109-23 213-13l-26 73H162z" />
      <path fill={night ? '#214753' : '#54877b'} d="M0 111l104-9q104 8 205 53t160 27q131-66 260-73l171-50v170H0z" />
      <Pines start={38} end={355} y={116} slope={76} base={25} color={night ? '#214753' : '#54877b'} count={57} />
      <Pines start={495} end={900} y={188} slope={-96} base={31} color={night ? '#214753' : '#54877b'} count={76} />
      {!night && <Birds x={317} y={77} color="#346266" />}
      <path fill={grove} d="M0 139l129 17q48 25 180 25l94 26-403 4zM519 193q203-27 381-97v116H457z" />
      <Pines start={18} end={362} y={170} slope={37} base={47} count={62} color={grove} />
      <Pines start={604} end={920} y={188} slope={-63} base={66} count={35} color={grove} />
      <path fill={`url(#${id}lake)`} d="M0 207H900V300H0z" />
      <path fill={night ? '#517381' : '#eaddb5'} d="M0 207h900v3H0zM57 213h442l-147 4H93z" />
      <Reflections x={441} y={210} color={night ? '#ffefc3' : '#fff1ba'} />
      <path opacity=".45" fill={grove} d="M508 225l153 15-76 14 145 4-93 15 165 5-123 8 111 14h110v-74z" />
      <path d="M631 237h70l-27 4h-58zm-43 8h68l-49 4h-33zm40 7h45l-14 4h-51zm-46 11h42l-16 2h-31z" fill={night ? '#ffba57' : '#d7c8a1'} opacity=".78" className="rx-reflections" />
      <Fir x={681} y={202} height={106} color={bank} />
      <Fir x={723} y={216} height={162} color={bank} />
      <Fir x={766} y={208} height={129} color={ink} />
      <Fir x={808} y={208} height={201} color={grove} />
      <Fir x={534} y={212} height={66} color={bank} />
      <g fill={night ? '#e2e3cd' : '#fffcf1'} opacity={night ? .44 : .87} className="rx-smoke">
        <path d="M649 105c-4-18 23-14 16-29s-51-7-42-32c-1 19 33 12 46 27s-19 20-20 34Z" />
      </g>
      <path fill="#563932" d="M642 143V99h14v46zM640 96h18v5h-18z" />
      <path fill={night ? '#4e3432' : '#a75932'} d="M562 218v-44l40-55 92 59v40z" />
      <path fill={roof} d="M600 100l64 13 44 87-64-9z" />
      <path d="M611 107l44 81m-28-78 42 81m-24-77 41 79" stroke={night ? '#b35542' : '#f07d44'} strokeWidth="3" />
      <path fill={ink} d="M546 193l53-94 53 95h-13v23h-80v-24z" />
      <path fill={`url(#${id}light)`} d="M566 188l33-62 32 62v26h-65z" />
      <path fill="none" stroke={trim} strokeWidth="6" strokeLinejoin="round" d="M545 194l54-95 53 96 56 7" />
      <path stroke="#54382a" strokeWidth="4" fill="none" d="M599 121v93m-27-40h54m-27-1-20-13m20 13 20-13m-39 14v40m38-40v40m-52-21h65" />
      <path fill={night ? '#ffc066' : '#ffcd7b'} d="M653 200h10v12h-10zm17 2h10v10h-10z" />
      <path fill={bank} d="M544 214h157q37-11 74-8l125-56v88H600l-48-4-42-6q13-9 34-14z" />
      <path fill={night ? '#725846' : '#cf9054'} d="M526 217l65-7 112 6-144 4-35 8-14-1z" />
      <path fill={ink} d="M438 222h153v5H438zm6 3h5v11h-5zm27 0h5v12h-5zm34 0h5v10h-5z" />
      <path d="M438 221h153" stroke={trim} strokeWidth="2.5" />
      <path fill={roof} d="M318 244q42 6 93-4l-17 14-58 2z" />
      <path stroke={ink} strokeWidth="3.5" d="M319 243q43 3 91-4m-59-4 36 24" />
      <Fir x={702} y={237} height={94} color={ink} />
      <Fir x={787} y={241} height={164} color={bank} />
      <Fir x={861} y={258} height={267} color={ink} />
      <path fill={ink} d="M516 300l108-20 74-3q59-16 111-23l91-58v104z" />
      <path fill={night ? '#487461' : '#599275'} d="M630 300q86-19 149-28l-9-20 19 9-3-19 16 18 14-9-3 12 22 3Z" />
      {night && <path className="rx-fireflies" d="M516 187h1m-27 7h1m46-62h1m208 63h1m-53-54h1m84 44h1m-1 43h1m-34-15h1" stroke="#ffdd75" strokeLinecap="round" strokeWidth="4" />}
    </>
  );
}
