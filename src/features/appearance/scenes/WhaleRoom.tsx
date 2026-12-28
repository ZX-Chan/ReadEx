import { Gradient, type LandscapeProps } from './sceneElements';

function Humpback({ night }: { night: boolean }) {
  const blue = night ? '#6283c6' : '#265078';
  const deep = night ? '#2c4587' : '#132e51';
  const light = night ? '#a5d8f1' : '#548fa6';
  const ivory = night ? '#b4ecfc' : '#daefe4';
  return (
    <g className="rx-whale-glide">
      <path fill={deep} d="M418 136q-34 44-101 45 59 11 121-28Z" />
      <path fill={blue} d="M265 97C302 74 372 59 435 81c42 15 66 27 103 28l20-7-8 9q72 0 105-54l8 5c-9 48-63 81-122 87-53 4-87 32-189 16-33-5-75-26-89-51q-6-12 2-17Z" />
      <path fill={light} d="M269 96c39-26 113-37 166-15 42 15 67 27 103 28l20-7-8 9q65 1 96-44-16 41-89 50-53 8-144-25c-51-17-79-11-144 4Z" />
      <path fill={deep} d="M280 123q57-31 136-5c90 31 189 16 235-28-34 50-95 56-124 62-77 17-117 24-175 13-28-5-53-18-72-42Z" />
      <path fill={ivory} d="M263 114c22 19 54 5 85 6 30 2 44 14 81 20 24 5 52 6 67 5-38 20-84 33-145 20-52-11-79-32-88-51Z" />
      <path fill="none" stroke={blue} opacity=".68" strokeWidth="1.7" d="M270 124q26 7 75 3m-68 3q37 10 77 4m-64 6q31 9 78 4m-65 4q33 10 81 6m-48 3q24 7 61 6" />
      <circle fill={ivory} cx="342" cy="111" r="4.6" />
      <circle fill={deep} cx="341" cy="110" r="3.4" />
      <circle fill="#fff" cx="340" cy="109" r="1.4" />
      <path fill="none" stroke={deep} d="M267 116q13 12 58 4m17-17q5-2 8 3" strokeLinecap="round" strokeWidth="2" />
      <path fill={light} d="M290 95q15-9 26-8-11 6-26 8Zm85-9q41 4 72 24-33-16-72-24Z" />
      <path stroke={ivory} strokeLinecap="round" opacity=".86" strokeWidth="3.2" d="M282 101h1m13 2h.1m67-12h3m22 6h1m23 7h7m20 9h2m44 8h1m18 2h1m8-6h4m25 3h1m49-6h3" />
      <g className="rx-whale-flipper">
        <path fill={deep} d="M372 134q36-6 70 31 37 41 82 43-32 18-106-13-35-19-46-61Z" />
        <path fill={blue} d="M374 131q66 5 104 60-51-15-66-31Z" />
        <path fill={ivory} d="M384 164q39 50 140 44-13 12-67 2l-11-5-4 2-15-9-5 1q-27-15-38-35Z" />
        <path fill="none" stroke={light} strokeWidth="3" d="m401 170 12 9m8 4 10 5m8 5 3 1" />
      </g>
      <g className="rx-whale-flukes">
        <path fill={blue} d="M646 76c4-28-20-42-56-45q33-15 68 15 26-27 78-14-23 8-48 24l-26 10-14 17Z" />
        <path fill={deep} d="M655 65q-1-24-53-35 43-1 56 20 14-18 66-19-32 11-48 28Z" />
        <path fill={ivory} d="M668 60q33-28 67-28-17 3-47 26l-10 1-12 6Z" />
      </g>
    </g>
  );
}

function Reef({ color }: { color: string }) {
  return <path fill={color} d="M0 300V99q24 5 63 67-6-38 10-73 11 22-2 41t21 49q-4-42 11-44-1 36 16 60 0-65 26-75-1 30-11 43t2 46q31-3 79 20l49 4q126 35 242-3l77 4 46-13 54-29q-4-45 11-60-5 35 8 55l26-8q1-65 14-76 14 12 2 28t2 42l24-35 23 13 37-51q-8-45 14-58 2 30 9 48l49-22v228Z" />;
}

function Shoal({ color }: { color: string }) {
  return (
    <g fill={color} className="rx-shoal">
      {[[89,95,1],[118,83,.68],[140,103,1.25],[145,69,.83],[182,87,1],[710,124,1],[744,104,.83],[758,130,1.4],[790,112,.8],[809,90,.67],[512,164,.76],[536,177,1],[567,165,.78]].map(([x,y,s]) => (
        <path key={x} transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'} d="M0 0q9-9 17-1l7-4v9l-7-5Q9 8 0 0Z" />
      ))}
    </g>
  );
}

export function WhaleRoom({ id, night }: LandscapeProps) {
  const wood = night ? '#211f39' : '#183446';
  const rim = night ? '#554356' : '#456571';
  const metal = night ? '#d99657' : '#dc844a';
  const gold = night ? '#ffdc83' : '#ffcb70';
  const water = night ? '#143264' : '#086182';
  return (
    <>
      <defs>
        <Gradient id={id + 'sea'} colors={night ? ['#2d91bb', '#175384', '#112953', '#101631'] : ['#b1f6e3', '#37c2c8', '#2789ab', '#193b68']} />
        <Gradient id={id + 'rays'} colors={['#fffdda', night ? '#8de8f5' : '#c5ffed', '#73ebec00']} />
        <Gradient id={id + 'lamp'} colors={['#fff2ad', '#ffc76380', '#ee846b00']} />
        <radialGradient id={id + 'glow'}>
          <stop stopColor="#ffdc85" stopOpacity=".73" />
          <stop offset="1" stopColor="#ffc266" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M0 0H900V300H0Z" fill={'url(#' + id + 'sea)'} />
      <path opacity=".48" fill={night ? '#a1e4eb' : '#fffde0'} d="M0 0h900v4l-136 6-58-2-65 7-87-10-98 9-99-6-84 6-69-6-103 9L0 9ZM213 21l71-3 38 2-56 2zm140-3h65l33 3-72-1zm102-1 47-4 38 2-42 3zm116 8 61-2 30 4zm170-11h80l-27 4-53-1z" />
      <path className="rx-sea-light" fill={'url(#' + id + 'rays)'} opacity={night ? .14 : .42} d="M315 0h42L134 250H62zm56 0h7L217 218H188zm135 0h43L387 276h-91zm-24 0h16L341 196h-27zm82 0h19L471 274h-82zm89 0h49l43 210h-96z" />
      <path fill={water} opacity=".4" d="M0 125q55 5 92 48l35 1 36-25 37 16 15 23 64 15q69 24 150 18l142-50 20 21 108-60 26 6 65-64 20 10 85-43v259H0Z" />
      <Reef color={water} />
      <Shoal color={night ? '#67deea' : '#fff5b8'} />
      <Humpback night={night} />
      <g opacity=".72" className="rx-sea-bubbles" fill="none" stroke="#cdfef8" strokeWidth="1.65">
        <circle cx="236" cy="117" r="8" /><circle cx="219" cy="92" r="4" />
        <circle cx="235" cy="74" r="3" /><circle cx="248" cy="86" r="2.3" />
        <circle cx="565" cy="194" r="3.8" /><circle cx="572" cy="207" r="7" />
        <circle cx="553" cy="213" r="3" /><circle cx="613" cy="131" r="2.8" />
      </g>
      <path fill={night ? '#0c1841' : '#0f4563'} d="M0 167l113 35 33 17 54 7q41 18 75 21 3-14 19-24-5 13-4 25l50 14q119 5 208-31l119-31 90-27 97-79 46-1v207H0Z" />
      <path d="M122 231q4-18-10-36m10 27q22-17 13-38m2 17 8-7m-8 11q-15-11-15-21m6 26-23-3-5-11m502 31q-20-18-19-38m9 21 9-21m-15 10-15-4m39 33q14-28 11-39m-3 15 12-6" fill="none" stroke={night ? '#ad77bd' : '#f98269'} strokeWidth="5" strokeLinecap="round" />
      {night && <path className="rx-twinkle" fill="none" stroke="#74ffe8" strokeLinecap="round" strokeWidth="3" d="M130 82h1m15 95h1m36 48h1m50-32h1m37 20h1m95-24h1m27 29h1m8 8h1m117-20h1m58-151h1m83 100h1m150-74h1m-605 97h1m40-112h1" />}
      <path fill="none" stroke={rim} strokeWidth="17" d="M152 300Q93 103 191-7M768 290Q845 138 759-4" />
      <path fill="none" stroke={wood} strokeWidth="9" d="M143 300Q84 103 182-7M778 290Q854 138 769-4" />
      <path fill="none" stroke={gold} strokeWidth="2.5" d="M159 300Q102 103 199-7M761 290Q836 138 751-4" />
      <path fill={wood} d="M0 0h50v300H0zm843 0h57v300h-57zM0 217Q421 296 900 190v110H0Z" />
      <path fill="none" stroke={rim} strokeWidth="6" d="M13 218Q421 296 897 190" />
      <g fill={rim} stroke={rim} strokeWidth="2">
        <path fill="none" d="M39 0v201L0 193M855 0v179l45-11M0 238q155 31 322 34" />
        <path d="M21 29v1m0 85v1m0 63v1m33 92v1m75 7v1m89 6v1m656-259v1m0 85v1" strokeLinecap="round" strokeWidth="8" />
      </g>
      <path fill={night ? '#4d3043' : '#92634e'} d="M331 289l93-37h366l110 20v28H331z" />
      <path fill={wood} d="M331 289h569v11H331z" />
      <path fill={metal} d="M382 272l189-19 269 13-190 18Z" opacity=".58" />
      <path fill={'url(#' + id + 'lamp)'} d="M642 157l-144 110 207 15-11-129Z" opacity={night ? .74 : .45} />
      <circle cx="663" cy="169" r="92" fill={'url(#' + id + 'glow)'} />
      <g strokeLinecap="round" fill="none">
        <path stroke={wood} strokeWidth="11" d="M725 256l-2-65-46-66" />
        <path stroke={gold} strokeWidth="3" d="M722 254l-2-62-46-65" />
      </g>
      <circle cx="724" cy="192" r="11" fill={metal} /><circle cx="724" cy="192" r="5" fill={gold} />
      <path fill={wood} d="M680 261q9-13 40-13t43 13v6h-83z" />
      <path fill={metal} d="M683 257q39-15 74 0v3h-75z" />
      <g transform="rotate(16 665 150)">
        <path fill={wood} d="M655 135v-17h22v17z" />
        <path fill={night ? '#c84940' : '#dd5034'} d="M627 166q0-39 37-39t40 39z" />
        <path fill="#ff9052" d="M628 166q2-31 30-38-18 12-16 38Z" />
        <path fill="#ffd979" d="M624 162h83v9h-83z" />
        <ellipse fill="#fffbca" cx="665" cy="170" rx="41" ry="5.5" />
        <path fill="#fff3bf" d="M651 173q14 18 29 0Z" />
      </g>
      <g stroke={wood} strokeWidth="2">
        <path fill="#af3e28" d="M513 266l38-23h110l23 23-73 13z" />
        <path fill="#ffe1a1" d="M531 270l12-25 64 5 52-9 12 22-63 12z" />
        <path fill="#fffae0" d="M526 265l19-26q30-3 57 11 31-21 58-15l15 24q-41-3-68 14-24-12-81-8Z" />
        <path fill="none" stroke="#b48968" d="m602 250 4 19m-58-22q20-1 40 6m-44 0q21-3 43 4m27-6q13-7 40-9m-38 14q15-9 43-9" />
        <path fill="#f25843" strokeWidth="1.6" d="M608 267l13 16-9-3-5 5-7-17" />
      </g>
      <path fill="#ec9654" d="M439 231h39l-4 25q-15 9-30 0zm39 5q20-5 10 15l-13 2-1-5q14-1 11-7h-8z" />
      <ellipse fill="#4b2935" cx="458" cy="231" rx="19" ry="3.4" stroke={gold} strokeWidth="2.3" />
      <path className="rx-smoke" fill="none" d="M455 222c-14-15 15-16 4-26" stroke="#fff3c7" strokeWidth="3" opacity=".67" />
      <g stroke={wood} strokeWidth="2.8">
        <path fill="#bc4431" d="M758 270l3-20h118v20z" />
        <path fill="#61a199" d="M779 249v-20h109v20z" />
        <path fill={metal} d="M767 228v-16h95v16z" />
      </g>
      <path fill="#f8daab" d="M767 256h86v9h-86zm39-22h75v10h-75zm-34-18h75v8h-75z" />
      <path stroke={gold} strokeWidth="4" d="M861 253v14m7-14v14m-82-35v14m8-14v14" />
    </>
  );
}
