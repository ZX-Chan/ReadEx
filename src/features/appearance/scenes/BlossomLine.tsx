import { Birds, Clouds, Sky, type LandscapeProps } from './sceneElements';

function StationCar({ id, night }: LandscapeProps) {
  const glass = night ? '#ffda90' : '#244a55';
  return (
    <g id={id + 'car'}>
      <path fill="#222d45" d="M3 39h174v12H3zM17 1l6-7h35l5 7zm104 0 6-7h35l5 7z" />
      <rect width="181" height="46" rx="6" fill={night ? '#769aa5' : '#fff2cd'} />
      <path fill={night ? '#095161' : '#13817f'} d="M0 28h181v16H0z" />
      <path fill="#e9ab4d" d="M0 32h181v3H0z" />
      <path fill={glass} d="M6 7h14v16H6zm24 0h10v16H30zm20 0h23v16H50zm27 0h24v16H77zm28 0h24v16h-24zm34 0h10v16h-10zm20 0h17v16h-17z" />
      <path fill="none" stroke="#356472" strokeWidth="1.6" d="M26 44V3h18v41m91 0V3h18v41" />
      <path fill={night ? '#ffc459' : '#d48c4a'} d="M173 2h6v4h-6zm-1 32h9v5h-9z" />
      <circle cx="23" cy="49" r="6" fill="#172642" /><circle cx="160" cy="49" r="6" fill="#172642" />
    </g>
  );
}

function BlossomTree({ id, night }: LandscapeProps) {
  const petals = night ? '#be769f' : '#ffafc2';
  const light = night ? '#ffa6bd' : '#ffe4e0';
  const shadow = night ? '#683b6d' : '#e981a0';
  return (
    <g id={id + 'bloom'}>
      <path fill={shadow} d="M-55 17q-16-8-8-27-4-17 12-21-3-19 19-17 4-17 26-11 13-6 19 11 25-8 30 15 22-1 19 21 18 12 4 23 0 16-17 16-12 19-30 7-12 16-24 3-18 6-22-5-17 8-28-15Z" />
      <path fill={petals} d="M-54 6q-9-21 7-23-15-20 5-23 1-19 22-13 15-22 33 4 24-7 26 11 22-3 16 14 23 1 8 23-3 17-27 11-10 17-23 8-18 9-27-3-27 7-24-8z" />
      <path fill={light} d="M-50-26q-8-13 10-16 1-18 22-11 9-20 25-6 13-4 12 12 18-7 21 10-4 9-17 6-6 16-21 6-12 12-18 0-15 11-19-2zm19 23 3-7 8 2-5 9zm44-8 3-6 6 5-6 4zm34-8 2-9 6 5-2 4zM-6 14l-3-8 9 3v5zm40-9 5-6 4 7-6 3z" />
    </g>
  );
}

export function BlossomLine({ night, id }: LandscapeProps) {
  const ridge = night ? '#3c3a68' : '#7d91b4';
  const ink = night ? '#1b203b' : '#55455c';
  const pink = night ? '#dc7393' : '#ff96af';
  const snow = night ? '#afaccd' : '#fff5ed';
  const town = night ? '#35335b' : '#b38188';
  return (
    <>
      <Sky id={id} night={night} x={552} y={74} r={night ? 29 : 47} sun="#f57164"
        colors={night ? ['#171736', '#5b4b81', '#f49e9e'] : ['#9fd3e0', '#ffdfc6', '#f6c1bb']}
        glow={night ? '#956085' : '#fff0cb'} />
      <defs>
        <StationCar id={id} night={night} />
        <BlossomTree id={id} night={night} />
        <g id={id + 'home'}>
          <path fill={night ? '#292b52' : '#bd9799'} d="M0 16h67v34H0z" />
          <path fill={ink} d="M-4 17 9 2h49l16 15z" />
          <path fill={night ? '#ffd68c' : '#fae2c5'} d="M6 22h17v8H6zm26 0h9v8h-9zm14 0h9v8h-9z" />
        </g>
      </defs>
      <Clouds opacity={night ? .13 : .76} />
      <path fill={ridge} d="M91 180q141-13 215-47 50-21 87-74l13 2 17-2q31 46 74 66 94 41 193 48v49H91z" />
      <path fill={snow} d="M286 142q60-25 107-83l13 2 17-2q36 55 92 74l-63-20 8 11-42-34 9 22-21-24-37 38 12-29-38 28 10-13z" />
      <path fill={night ? '#685886' : '#bac4ca'} d="M0 112l146 2 80 32 78-7 71 20 67-12 29-1 86-19 45 9 60-26 47 6 111-37 80 16v145H0Z" />
      <path fill={night ? '#4a3d6b' : '#fff1eb'} opacity=".68" d="M130 156q96-26 223-14l101 10 138-9-57 19-291 8z" />
      {!night && <Birds x={318} y={67} color="#67556c" />}
      <path fill={town} d="M0 181l279-13 72-7 140 11 98-10 57 12 254-44v170H0z" />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (
        <use key={i} href={'#' + id + 'home'} x={58 + i * 70} y={149 + (i * 7 % 17)} />
      ))}
      <path fill={night ? '#38345b' : '#e5c1bd'} d="M0 232h900v68H0z" />
      <use href={'#' + id + 'bloom'} transform="translate(214 186) scale(.92)" />
      <use href={'#' + id + 'bloom'} transform="translate(721 168) scale(.86)" />
      <path fill={ink} d="M0 221h900v14H0zm30 10h100v69H95q-4-53-65-55zm115 0h244v69h-27q-12-58-92-58-84 0-97 58h-28zm244 0h230v69h-24q-12-58-89-58-82 0-91 58h-26zm230 0h257v69h-26q-9-58-93-58-93 0-105 58h-33z" />
      <g fill="none" stroke={ink}>
        <path d="M0 114q169 46 317 4 220 47 408-8 111 37 215 7M0 125q177 40 317 1 212 43 408-9 84 29 202 7" strokeWidth="1.7" />
        <path d="M318 223V104m-19 20h43m384 99V97m-24 19h48" strokeWidth="5" />
      </g>
      <g className="rx-train">
        <path d="M475 167l-17-12 20-11h-22" fill="none" stroke={ink} strokeWidth="3" />
        <use href={'#' + id + 'car'} x="284" y="166" />
        <use href={'#' + id + 'car'} x="468" y="166" />
        <use href={'#' + id + 'car'} x="100" y="166" />
        {night && <circle cx={646} cy={203} r="26" fill={`url(#${id}sun)`} />}
      </g>
      <path stroke={night ? '#ae7690' : '#b97468'} strokeWidth="4" d="M0 227h900" />
      <use href={'#' + id + 'bloom'} transform="translate(168 280) scale(1.5)" />
      <use href={'#' + id + 'bloom'} transform="translate(326 320) scale(1.12)" />
      <use href={'#' + id + 'bloom'} transform="translate(763 288) scale(1.38)" />
      <path fill={ink} d="M900 300h-75l2-135-46-74-35-24-77 3-79-13 86-1 62-5-33-51h20l43 53 44 23 32 47-6-60-34-63h96z" />
      <use href={'#' + id + 'bloom'} transform="translate(648 12) scale(1.1)" />
      <use href={'#' + id + 'bloom'} transform="translate(749 17) scale(1.3)" />
      <use href={'#' + id + 'bloom'} transform="translate(878 41) scale(1.9)" />
      <use href={'#' + id + 'bloom'} transform="translate(820 88) scale(.85)" />
      <use href={'#' + id + 'bloom'} transform="translate(839 263) scale(1.08)" />
      <path className="rx-petals" fill={pink} d="M588 118q4-11 13-9-3 12-13 9m126-35q2-9 10-9 1 9-10 9M420 238q-2 10-13 8 5-10 13-8m346-71q-3-10 9-12 0 9-9 12M597 27q-5-6 6-11 3 9-6 11M503 157q4-10 12-9-5 9-12 9m178-19q-6-8 1-12 7 7-1 12zM468 274q-3-7 6-10 6 7-6 10M260 91q-3-7 6-10 6 7-6 10" />
    </>
  );
}
