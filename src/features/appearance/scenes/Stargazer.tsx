import { Gradient, Pines, Sky, type LandscapeProps } from './sceneElements';

export function Stargazer({ night, id }: LandscapeProps) {
  const far = night ? '#242152' : '#847cba';
  const mid = night ? '#1c2151' : '#525896';
  const ink = night ? '#0c102d' : '#292950';
  const dome = night ? '#6389ac' : '#f5ede6';
  const window = night ? '#ffb960' : '#425587';
  return (
    <>
      <Sky id={id} night={night} x={396} y={94} r={64} hideDisc
        colors={night ? ['#0b0e30', '#3b2867', '#ae607c'] : ['#9797da', '#f2c1ca', '#faddb2']}
        glow={night ? '#896bc4' : '#ffdda8'} />
      <defs>
        <Gradient id={id + 'planet'} colors={night ? ['#ffdf9c', '#e19083', '#9b5a9e'] : ['#fffbda', '#f99e72', '#db6180']} />
        <Gradient id={id + 'dome'} horizontal colors={night ? ['#afbdff', '#5b74a7', '#1a2a61'] : ['#fff9de', '#c9c9f0', '#7378aa']} />
        <Gradient id={id + 'dust'} horizontal colors={['#c6d8ff00', '#c6d8ffcc', '#fffbe7']} />
        <path id={id + 'star'} d="M0-10 2-2 9 0 2 2 0 11-2 2-9 0-2-2z" />
      </defs>
      <path d="M41 225Q464-35 920 34M238 181Q485-37 920 57" fill="none" stroke="#ffe5ad" strokeWidth="1.35" opacity=".58" />
      <circle cx="588" cy="31" r="5" fill="#fffada" />
      <circle cx="277" cy="148" r="3" fill="#fffada" />
      <g transform="translate(394 95) rotate(-20)">
        <circle r="54" fill={`url(#${id}planet)`} />
        <path d="M-51-18Q0 0 52-18l1 10Q1 10-54-8zm16 59q39 8 74-4l-12 10q-26 8-54 0z" fill="#ffebbf" opacity=".5" />
        <path d="M-51-14C-241-3-27 45 85 15c52-14 6-28-34-29 66 12-124 30-136 11q-5-6 34-11Z" fill="#fff0bc" />
        <path d="M-80-16c-131 17 21 68 163 39q75-17 17-34" fill="none" stroke="#ffe3b3" strokeWidth="2" />
      </g>
      <g stroke="#fff2bc" strokeWidth="1.6" fill="none">
        <path d="M678 32l28 23 31 6 22 31 55-15 12-28-89 12M138 45l36 26 23-31 25 52 39-28" opacity=".66" />
      </g>
      <g fill="#fffadd">
        <use href={'#' + id + 'star'} x="706" y="55" />
        <use href={'#' + id + 'star'} x="759" y="92" />
        <use href={'#' + id + 'star'} x="826" y="49" />
        <use href={'#' + id + 'star'} x="174" y="71" />
        <use href={'#' + id + 'star'} x="276" y="44" />
        <use href={'#' + id + 'star'} x="493" y="119" />
        <path d="M678 32h.1m59 29h.1m77 16h.1M138 45h.1m59-5h.1m25 52h.1m39-28h.1" stroke="#ffeebc" strokeWidth="7" strokeLinecap="round" />
      </g>
      {night && <g className="rx-meteor">
        <path d="M380 92l146-86-142 88z" fill={`url(#${id}dust)`} transform="rotate(180 453 50)" />
        <circle cx="382" cy="93" r="2" fill="#fff" />
      </g>}
      <path fill={far} d="M0 131l104-38 95 31 39-8 48 35 83 9 86-21 51 8 48-13 61-13 67 32 109-36 109 27v156H0z" />
      <path fill={mid} d="M0 207l126-52 55 15 55-8 122 48 55-11 44-13 80 9 80-12 42 6 123-21 118-69v201H0z" />
      <path fill={ink} d="M0 227l208-28 68 12 77 25 62-1 46-24 78-11 158-7 56 13 91-22 56-37v153H0z" />
      <Pines start={185} end={340} y={213} slope={27} count={32} base={33} color={ink} />
      <Pines start={766} end={910} y={212} slope={-59} count={17} base={62} color={ink} />
      <path fill={mid} d="M225 300q124-13 226-47l69-31 80-14q-81 20-93 34l-11 12 57-4 163-31-82 47-71 13-47 21Z" />
      <path fill={night ? '#e9b572' : '#ffd9a8'} d="M441 300q292-60 149-73-42-2 6-15l28-6-28 10q-24 7 21 10 126 17-123 74Z" />
      <g>
        <path fill={ink} d="M525 141h172v15H525zm6 21h155v47H531z" />
        <path fill={`url(#${id}dome)`} d="M536 142a75 75 0 1 1 150 0zM538 155h145v10H538zm0 27h145v24H538z" />
        <path fill={ink} d="M562 143q8-68 36-75 7-4 25 0-30 17-27 75z" />
        <path stroke={dome} d="M551 142q1-56 45-75m50 74q-5-62-28-73m51 73q-4-63-51-73" fill="none" strokeWidth="3" />
        <g transform="translate(580 112) rotate(36)">
          <path fill={ink} d="M-89-12H0v24h-89z" />
          <path fill={night ? '#5486ab' : '#8998cf'} d="M-89-12H-9v8h-80z" />
          <path fill={ink} d="M-95-16h10v32h-10zm25 1h5v29h-5z" />
          <path fill={night ? '#e8b370' : '#f89f60'} d="M-86-13h6v26h-6zm26 0h4v26h-4z" />
        </g>
        <path d="M518 142v-10h183v10m-161-10v11m31-11v10m43-10v10m32-10v10m35-10v10" stroke={ink} strokeWidth="2.4" fill="none" />
        <path stroke={window} strokeWidth="10" strokeDasharray="12 6" d="M544 173h134" />
        <path fill={ink} d="M601 208v-10a10 10 0 0 1 20 0v10z" />
        <path fill={window} d="M606 206v-9a5 5 0 0 1 10 0v9z" />
      </g>
      <path d="M740 200l-11-32-14 34m15-30 19-33" fill="none" stroke={ink} strokeWidth="5" />
      <path fill={dome} d="M706 140q2 49 46 26z" />
      <path fill={night ? '#f6a65b' : '#e5a484'} d="M447 208h5v5h-5zm-26 10h5v4h-5zm-6 6h4v4h-4zm-72-9h5v4h-5zm447-34h4v5h-4zm-24 38h7v4h-7z" />
    </>
  );
}
