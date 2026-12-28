import { Birds, Clouds, Gradient, Reflections, Sky, type LandscapeProps } from './sceneElements';

export function CapeLight({ night, id }: LandscapeProps) {
  const ink = night ? '#0b2037' : '#213e5a';
  const brick = night ? '#ae493b' : '#de5137';
  const white = night ? '#a3c2ce' : '#fffbdf';
  const foam = night ? '#7cb9cd' : '#ffffec';
  return (
    <>
      <Sky id={id} night={night} x={383} y={84} r={night ? 31 : 46} sun="#fff8ce"
        colors={night ? ['#0c1b3d', '#365888', '#86b6c9'] : ['#6fc9ea', '#fbe8cf', '#bde7e9']}
        glow={night ? '#79a3ce' : '#ffdc7b'} />
      <defs>
        <Gradient id={id + 'sea'} colors={night ? ['#346384', '#051f3d'] : ['#5fc1c4', '#117aaa']} />
        <Gradient id={id + 'beam'} horizontal colors={['#fff2a800', '#fff9b84d', '#fffdd9']} />
      </defs>
      <Clouds color={night ? '#aac7ec' : '#fffdf1'} opacity={night ? .16 : .91} />
      <path fill={night ? '#283a64' : '#fff8e6'} d="M0 131q53-63 133-42c44-28 114-24 127 14q52-11 64 14l103 6-93 6 96 4H0zM701 101q45-9 73-8 26-28 58-15 17-23 68-11v43l-236-2z" />
      <path fill={night ? '#253f66' : '#699eb5'} d="M0 117q77-15 100-9l72 23 91 9 46 18 52 12H0zm445 46 63-11 20-9 63-1 74-24 83 2 85-15 67-20v97H430z" />
      {!night && <Birds x={493} y={79} color={ink} />}
      <path fill={`url(#${id}sea)`} d="M0 166h900v134H0z" />
      <path fill={foam} opacity=".72" d="M0 166h604l-41 3H0zM151 179h148l-71 3h-55zm269 3h78l11 2h-92zM0 224h182l-54 3H0zm216 0h86l-14 2h-85z" />
      <Reflections x={385} y={167} color={night ? '#f9ebbb' : '#fff4bd'} />
      <g className="rx-bob">
        <path fill={ink} d="M300 213l58-3-9 8-38 1z" />
        <path stroke={ink} d="M328 157v56" strokeWidth="2" />
        <path fill={white} d="M325 161v46l-29 3q23-20 29-49z" />
        <path fill={night ? '#e0a66f' : '#fc9358'} d="M331 170v37l22-1q-5-15-22-36z" />
        <path fill={foam} d="M307 220h46l-81 4z" />
      </g>
      <path fill={ink} d="M900 108l-101 24-83 24-88 3-72 10-26 29 6 17-42 17 8 20-75 14-32 34h505z" />
      <path fill={night ? '#1b3454' : '#4b6679'} d="M584 177l-36 11-17 29-37 15 27 8 34-17zm12 0-18 25 16 6-23 42 50-23 34-61zm78-6-26 46-14 20 13 5 38-47 13-18zm53-4-35 47-52 46 27 4 45-45 46-20 48-54zM438 268l-29 18 44 1 59-25z" />
      <path fill={night ? '#336357' : '#76a74c'} d="M518 185l55-29 63 2 50-10 39 2 80-27 65-8 30-20v57l-73-2-92 24-111-3z" />
      <path fill={night ? '#9bb290' : '#decb73'} d="M587 164l40-4 21 1 26-7 28 2-37 7-42 2-93 17Z" />
      <g>
        <path fill={white} d="M593 161l12-87h36l13 87z" />
        <path fill={brick} d="M599 117l3-22h42l4 22zm-5 39 3-18h53l3 18z" />
        <path fill={ink} opacity=".3" d="M631 74l-2 45-7 42h32l-13-87z" />
        <path fill={ink} d="M615 161v-11a7 7 0 0 1 14 0v11zM618 121h7v12h-7zm0-38h7v9h-7z" />
        <path fill={ink} d="M594 72h58v5l-12 4h-34l-12-4zm11-31h36v32h-36z" />
        <path fill={night ? '#fff29f' : '#fbe1a4'} d="M609 46h7v16h-7zm10 0h13v16h-13zm16 0h3v16h-3z" />
        <path d="M623 18v14m-30 42V61h60v13m-54-12v11m48-11v11" stroke={ink} strokeWidth="2.4" fill="none" />
        <path fill={brick} d="M598 44l25-16 25 16z" />
        <circle cx="623" cy="20" r="3.8" fill={ink} />
        {night && <g className="rx-beacon">
          <path d="M609 49L58-17v148l551-72z" fill={`url(#${id}beam)`} />
          <circle cx="616" cy="55" r="57" fill={`url(#${id}sun)`} />
        </g>}
      </g>
      <path fill={white} d="M656 132h67v23h-67z" />
      <path fill={brick} d="M642 134l13-18h53l20 18z" />
      <path fill={night ? '#ffd178' : ink} d="M661 139h8v10h-8zm15 0h8v10h-8zm28-4h11v18h-11z" />
      <path fill={ink} d="M702 124l-10 10v21h-4v-20z" />
      <path d="M492 256q-59-2-82 7l-47 3m66 1-98 13-29-1m240-38-56-4-25 6h-51" fill="none" strokeWidth="3.5" stroke={foam} />
      <path fill={foam} opacity=".8" d="M30 271q94-25 210 2l-49-3-81-4zM381 294q-123-3-137 6h117zM505 229l-59 7 29-8 18-20-1 13 16-9z" />
      <path fill={night ? '#122a3d' : '#376c59'} d="M900 118l-42 46-62 23-31 45-82 20-42 39-92 9h351z" />
      <path stroke={night ? '#8abb96' : '#c5ce69'} strokeWidth="4" fill="none" d="M833 244q14-46 2-71m-8 58q-8-31-33-32m50 16q3-29 25-54m-117 115q14-27-3-45m-5 37-34-15" />
      <path fill={ink} d="M900 187l-90 44-61 62-61 7h212z" />
      <path fill={night ? '#ffc089' : '#ffb041'} d="M827 183a7 7 0 1 1 9-9 8 8 0 1 1-9 9M784 199a7 7 0 1 1 8-5 6 6 0 1 1-8 5M743 232a6 6 0 1 1 8-7 6 6 0 1 1-8 7M866 169a6 6 0 1 1 7-8 7 7 0 1 1-7 8" />
    </>
  );
}
