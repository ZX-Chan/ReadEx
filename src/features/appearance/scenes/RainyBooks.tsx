import { Gradient, Sky, type LandscapeProps } from './sceneElements';

const drops = Array.from({ length: 152 }, (_, i) =>
  'M' + ((i * 251 + i * i) % 1001) + ' ' + ((i * 123 + i * i * 7) % 400 - 70) + 'l-4 14').join('');

function BookRow({ id }: { id: string }) {
  return (
    <g id={id + 'row'}>
      <path fill="#a1392e" d="M0 0v-20h6v20zm26 0v-23h7V0zm36 0v-18h9V0z" />
      <path fill="#2e6860" d="M7 0v-24h8V0zm29 0-2-18 6-1 2 19zm11 0v-15h8V0z" />
      <path fill="#65403e" d="M16 0v-15h7V0zm40 0v-25h5V0zm22 0-5-22 5-1L84 0z" />
      <path stroke="#ffd68a" strokeWidth="1.6" d="M8-19h6m-6 3h6m13 0h5m-5-3h5m25 0h3m3 7h7m-7 4h7M17-6h5" />
    </g>
  );
}

export function RainyBooks({ id, night }: LandscapeProps) {
  const ink = night ? '#161927' : '#333541';
  const wall = night ? '#6b3540' : '#ad6248';
  const timber = night ? '#53302e' : '#71392b';
  const roof = night ? '#163442' : '#285259';
  const canvas = night ? '#bf5536' : '#b8472c';
  const lamp = night ? '#ffc34f' : '#ffe296';
  const pils = night ? '#ba8c60' : '#e6d5b9';
  const city = night ? '#252b46' : '#797780';
  return (
    <>
      <Sky id={id} night={false} hideDisc x={280} y={175} r={60}
        colors={night ? ['#0e1734', '#4c4460', '#973f41'] : ['#75949d', '#f0c495', '#ffda88']}
        glow={night ? '#823747' : '#f9dca9'} />
      <defs>
        <Gradient id={id + 'glass'} colors={night ? ['#ffa131', '#fff3af', '#f18930'] : ['#ffe2a8', '#fff0c3', '#e89959']} />
        <Gradient id={id + 'street'} colors={night ? ['#57404d', '#1b2438'] : ['#aca19a', '#686879']} />
        <radialGradient id={id + 'globe'}>
          <stop stopColor="#fff5ac" />
          <stop offset=".54" stopColor="#f9a046" stopOpacity=".28" />
          <stop offset="1" stopColor="#ff8f24" stopOpacity="0" />
        </radialGradient>
        <BookRow id={id} />
        <g id={id + 'streetlamp'}>
          <circle cx="0" cy="-113" r="70" fill={`url(#${id}globe)`} />
          <path fill={ink} d="M-8 0v-10h4v-85l-7-4-6-31h34l-6 31-7 4v85h4V0zm-12-131L0-147l20 16z" />
          <path fill="#ffe48a" d="M-12-126h10v23h-6zm14 0h10l-4 23H2z" />
        </g>
        <g id={id + 'plant'}>
          <path fill={night ? '#315355' : '#426a43'} d="M-3-24q-38-7-34-25 24 0 31 16-25-17-17-33 18 7 21 30-7-32 9-46 12 18-2 46 0-20 22-24 5 16-23 29 39-26 32-4-14 15-39 11Z" />
          <path fill="#c06239" d="M-18-26h36L13 0h-26z" />
          <path fill="#ec9650" d="M-20-29h40v7h-40z" />
        </g>
      </defs>
      <path fill={night ? '#404263' : '#a29690'} d="M0 75h46V43h32v24h56v29h49v46h50v-27h30l9-48 7 48h28V93h32V72h33V31h12v41h25v66h92v81H0z" />
      <path fill={city} d="M0 35h69l72 42v141H0zm154 98 32-31 30 32v80h-62zm135 21 20-14v-22h10v15l16-11 40 36v53h-86zM374 98l90-59v183h-90z" />
      <path stroke={pils} strokeDasharray="8 14" strokeWidth="14" d="M22 101h102m0 33H22m141 15h42m-42 26h39m111-16h39m-30 24h30m36-65h60m0 32h-60" />
      <path d="M0 200l270 3 630-5v102H0z" fill={`url(#${id}street)`} />
      <path fill={ink} opacity=".8" d="M0 214h230L0 300zm300-6h537l63 64H414z" />
      <path fill={lamp} opacity=".63" className="rx-reflections" d="M354 223h43l-8 3h-46zm-14 11h73l-22 3h-43zm10 10h61l-20 5h-42zm9 13h40l-9 5h-26zm-11 16h61l-41 8h-54zM513 265h205l-33 5H522zm45 11h187l-50 5H526zm27 11h109l33 5H558zM189 266l84-41-43 34z" />
      <use href={'#' + id + 'streetlamp'} transform="translate(219 211) scale(.42)" />
      <use href={'#' + id + 'streetlamp'} transform="translate(293 213) scale(.34)" />
      <use href={'#' + id + 'streetlamp'} transform="translate(376 223) scale(.91)" />
      <path fill={wall} d="M447 0h453v238H447z" />
      <path fill={roof} d="M442 0h458v16H442zM442 24h458v58H442zm-5 175h463v47H437z" />
      <path fill={timber} d="M463 77h349v157H463z" />
      <path fill={`url(#${id}glass)`} d="M478 98h179v102H478zm201-1h107v100H679z" />
      <path d="M480 166h176m-176 32h176" stroke={timber} strokeWidth="6" />
      <use href={'#' + id + 'row'} x="483" y="165" />
      <use href={'#' + id + 'row'} x="571" y="165" />
      <use href={'#' + id + 'row'} x="483" y="196" />
      <path fill={timber} d="M480 137h177v5H480zm84-33h6v98h-6zm168-5h4v99h-4zm-53 35h108v4H679z" />
      <path fill={ink} d="M601 189q-8-5-7-17l7 6q6-2 12 0l6-7v11c24-6 28 9 25 13h-47q-3-3 4-6z" />
      <path fill="none" stroke={ink} strokeLinecap="round" strokeWidth="4.5" d="M638 193q18-5 13 11t-13 12" />
      <path stroke={timber} strokeWidth="2.5" d="M704 143l13-16 14 16" fill="none" />
      <rect x="695" y="142" width="44" height="22" rx="2" transform="rotate(-8 717 153)" fill={roof} />
      <circle cx="692" cy="181" r="5" fill={timber} />
      <path fill={ink} d="M429 238h471v12H429z" />
      <path fill={canvas} d="M451 69h365l19 42H431z" />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
        <g key={i} transform={`translate(${431 + i * 40} 110)`} fill={i % 2 ? '#ffe8b5' : canvas}>
          <path d={`M0 0l${20 - i * 4} -41h36L40 0v3a20 12 0 0 1-40 0z`} />
        </g>
      ))}
      <path fill="none" stroke={lamp} strokeWidth="3.4" strokeLinejoin="round" d="M603 45q12-6 25 3 12-9 25-3v15q-13-5-25 2-12-7-25-2zm25 3v13m-113-9h68m90 0h68" />
      <path fill={ink} d="M443 33h9v203h-9zm375-33h12v244h-12zM427 63h453v6H427zM851 27h49v151h-49z" />
      <use href={'#' + id + 'plant'} transform="translate(461 243) scale(.88)" />
      <use href={'#' + id + 'plant'} transform="translate(815 247) scale(1.1)" />
      <use href={'#' + id + 'plant'} transform="translate(854 248) scale(.8)" />
      <path fill={ink} d="M0 0h215q-7 36-36 23-17 37-49 16-21 26-49 15-19 22-41 15L0 78zm632 0h268v132q-19-2-22-31-25 4-31-31-38-5-35-30-31 4-48-25-17 9-42-4z" />
      <path stroke={night ? '#a9c4e8' : '#fff4cd'} strokeLinecap="round" strokeWidth="1.55" opacity={night ? .52 : .6} className="rx-rain" d={drops} />
      <path fill="none" stroke={pils} strokeWidth="2" opacity=".65" d="M204 280a27 3 0 1 0 54 0 27 3 0 1 0-54 0zm182-30a14 3 0 1 0 28 0 14 3 0 1 0-28 0zm372 24a35 4 0 1 0 70 0 35 4 0 1 0-70 0z" />
    </>
  );
}
