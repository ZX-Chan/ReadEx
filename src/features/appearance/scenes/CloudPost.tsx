import { Birds, Clouds, Sky, type LandscapeProps } from './sceneElements';

function Airmail({ night }: { night: boolean }) {
  const iron = night ? '#382544' : '#674043';
  const red = night ? '#c44b57' : '#df4430';
  const cream = night ? '#f4bb90' : '#ffeabb';
  return (
    <g className="rx-airship">
      <path fill="none" stroke={iron} strokeWidth="2.2" d="M297 99l29 37h46l34-40m-3 25-25 15m-45-36 6 36m27-36-4 36" />
      <path fill={iron} d="M315 126h70l-10 18h-37q-19 0-23-18Z" />
      <path fill={red} d="M319 129h59l-5 10h-40q-7 0-14-10Z" />
      <path stroke={iron} strokeWidth="4" d="M377 137h16" />
      <path className="rx-propeller" fill={iron} d="M391 136q-12-26 0-23 7 1 1 23 13 26 1 23-6-1-2-23Z" />
      <path fill="#ffed94" d="M327 128h9v6h-6zm13 0h8v6h-8zm12 0h8v6h-8zm12 0h8v6h-8z" />
      <path fill={iron} d="M395 63l14-19 46-4-14 31v26l13 26-39-2-26-25Z" />
      <path fill={red} d="M399 65l12-18 39-4-14 30v24l13 23-33-2-21-25Z" />
      <path fill={cream} d="M419 46l7-1-6 19-7 2zm-2 59 8 1 5 14-8-1z" />
      <path fill={iron} d="M259 82c0-24 30-45 79-45 42 0 86 18 112 45-27 26-70 39-116 39-42 0-75-15-75-39Z" />
      <path fill={cream} d="M262 82c0-22 29-42 76-42 43 0 85 19 108 42-28 24-71 36-112 36-41 0-72-14-72-36Z" />
      <path fill={red} d="M266 68c38-24 122-20 179 14-36-12-139-21-183 0zm-4 15c36 18 113 19 183-1-51 34-154 33-177 16Z" />
      <path fill={iron} opacity=".22" d="M263 86c21 20 132 20 183-4-32 29-81 37-116 36-40 0-64-16-67-32Z" />
      <path fill="none" stroke={red} strokeWidth="5" d="M305 45q-35 35-1 69m84-65q31 32 0 62" />
      <path fill={red} stroke={cream} strokeWidth="3.5" d="M305 82a30 30 0 1 1 60 0 30 30 0 1 1-60 0" />
      <path fill="#fff9dc" d="M315 69h40v26h-40z" />
      <path fill="none" stroke={red} strokeWidth="2.6" d="M314 69l21 16 21-16m-42 26 15-14m12 0 15 14" />
      <path fill={red} stroke={iron} strokeWidth="1.8" d="M404 85q31-12 64-6l-3 6q-31 10-61 0Z" />
      <path stroke="#fff2b9" strokeWidth="2" d="M420 83h26" />
    </g>
  );
}

function ClockTower({ night }: { night: boolean }) {
  const timber = night ? '#281d40' : '#732f38';
  const shade = night ? '#473359' : '#a55448';
  const brick = night ? '#805375' : '#dd8b5e';
  const tile = night ? '#a33854' : '#c23831';
  const roof = night ? '#dd5c4e' : '#ef5730';
  const wall = night ? '#da9470' : '#fff1b2';
  const edge = night ? '#ffa759' : '#ffb049';
  const glass = night ? '#fff48d' : '#354867';
  return (
    <>
      <path stroke={timber} strokeWidth="3.5" d="M659 64V13" />
      <path className="rx-post-flag" fill={roof} d="M659 15q13-6 28 1t25 2l-8 8 4 8q-12 2-25-3t-24-1Z" />
      <circle cx="659" cy="12" r="3.7" fill={edge} />
      <path fill={timber} d="M626 85h71v116h-71Z" />
      <path fill={wall} d="M630 90h42v105h-42Z" />
      <path fill={brick} d="M672 90h21v105h-21Z" />
      <path fill={shade} d="M682 97h5v14h-5zm0 21h5v14h-5zm-54 15h67v5h-67z" />
      <path fill={timber} d="M613 92q31-37 46-65 14 30 48 65v4h-94Z" />
      <path fill={roof} d="M619 89l40-58 21 58Z" />
      <path fill={tile} d="M659 31l42 58h-25Z" />
      <path fill={edge} d="M654 42l5-11 5 11Z" />
      <path fill={timber} d="M646 90v-9q6-13 13 0v9Z" />
      <circle cx="651" cy="108" r="17.5" fill="#ffefab" stroke={timber} strokeWidth="3.5" />
      <path fill="none" stroke={timber} strokeWidth="2.5" strokeLinecap="round" d="M642 103l9 5 9-8m-9-7v2m0 26v2m-15-15h1m27 0h1" />
      <path fill={timber} d="M545 145h85v56h-85zm148 0h81v56h-81z" />
      <path fill={wall} d="M549 151h60v45h-60zm151 1h52v44h-52z" />
      <path fill={brick} d="M752 156h18v40h-18z" />
      <path fill={shade} d="M715 135v-29h16v33zM587 135v-33h14v33z" />
      <path fill={timber} d="M713 102h20v6h-20zM585 98h18v6h-18zM533 161v-6l32-39h54l21 43zm140 0 22-36h52l37 34v5z" />
      <path fill={roof} d="M538 156l29-37h50l16 36Zm145 1 14-29h48l30 31Z" />
      <path fill={tile} d="M545 147l6-8h74l4 8zm142 2 4-8h67l9 9z" />
      <path fill={timber} d="M554 164v-3l22-27 24 27v3z" />
      <path fill={wall} d="M559 164l17-22 20 23z" />
      <path fill={timber} d="M605 155l42-35 53 33v47h-95Z" />
      <path fill={wall} d="M610 156l37-27 32 26v41h-69Z" />
      <path fill={brick} d="M679 155h16v39h-16Z" />
      <path fill={timber} d="M591 163l55-47 70 45h-16l-54-32-42 34Z" />
      <path fill={roof} d="M591 159l55-46 70 45h-10l-60-38-49 39Z" />
      <path fill={tile} d="M630 143h31v17h-31Z" />
      <path fill="none" stroke="#fff3b7" strokeWidth="1.8" d="M631 144l14 10 15-10m0 15-11-8m-18 8 11-8" />
      <path fill={timber} d="M632 199v-23a13 13 0 0 1 26 0v23Z" />
      <path fill={tile} d="M635 199v-23a10 10 0 0 1 20 0v23Z" />
      <path fill={glass} d="M637 179v-4a8 8 0 0 1 16 0v4Z" />
      <path fill="none" stroke={timber} strokeWidth="2" d="M645 166v32m-12-24h25" />
      <path stroke={timber} fill={glass} strokeWidth="3" d="M558 168h13v19h-13zm23 0h13v19h-13zm129 2h13v17h-13zm21 0h13v17h-13z" />
      <path stroke={timber} strokeWidth="2" d="M556 177h40m113 1h37m-30-8v17m21-17v17m-172-21v21m22-21v21" />
      <path stroke={shade} strokeWidth="3.6" d="M616 170h8m-10 7h6m48 9h7m-10 6h6m88-19h5m-7 9h6" />
      <path stroke={brick} strokeWidth="4" d="M625 199h40m-46 5h53" />
    </>
  );
}

export function CloudPost({ id, night }: LandscapeProps) {
  const rock = night ? '#312547' : '#84484b';
  const rockLight = night ? '#583657' : '#c76a50';
  const turf = night ? '#1c4449' : '#396455';
  const leaf = night ? '#3d7273' : '#77a258';
  const moss = night ? '#82ae80' : '#ccd566';
  const fluff = night ? '#7086bf' : '#fff8d9';
  const cloud = night ? '#46558e' : '#ffc28f';
  const front = night ? '#243567' : '#ee8379';
  return (
    <>
      <Sky id={id} night={night} colors={night ? ['#192553','#394a92','#995986','#f8a16e'] : ['#ed8568','#ffb373','#ffe09d','#fda289']}
        glow={night ? '#8dabfc' : '#fff08c'} x={521} y={65} r={33} />
      <Clouds color={fluff} opacity={night ? .24 : .48} />
      <path fill={fluff} opacity=".66" d="M0 129q26-25 62-5 8-24 45-13 19-25 48 7 29-9 42 6 42-3 60 12H0ZM403 169q9-9 43-8 4-12 21-9 15-35 49-22 15-29 39-21 21 4 27 40h83v24zM714 93q18-10 43-7 7-16 35-10 11-28 39-19 29-52 73-36v82Z" />
      <path fill={cloud} d="M0 181q33-25 74-5 40-44 83-4 60-6 84 37 20-16 47-6 16-27 43-17 18-24 44-8 23-3 30 21l308 6q13-17 39-15 45-45 69-40 27-46 90-49v205H0Z" />
      <Birds x={172} y={77} color={rock} />
      <Birds x={814} y={48} color={rock} />
      <g opacity=".86">
        <path fill={rockLight} d="M86 173l26 36 13 5 16 23 39-23 26-42Z" />
        <path fill={rock} d="M137 181l4 56 15-40 24 17 26-42Z" />
        <path fill={turf} d="M93 170l19-48 12 37 42 4 13-51 9 31 10-14 8 46-26 12-74-7Z" />
        <path stroke={rock} strokeWidth="3" fill={night ? '#83637d' : '#ffdfa0'} d="M123 173v-41l22-18 25 20v39z" />
        <path fill="#cd4b46" d="M115 137l24-28h19l20 28z" />
        <path fill={night ? '#fff18e' : rock} d="M134 144h8v12h-8zm16 0h8v12h-8z" />
        <path fill={moss} d="M82 171q60-14 125 0l-26 6-79-1Z" />
      </g>
      <Airmail night={night} />
      <path fill={rockLight} d="M461 204l26 34 30 14 10 25 16-3 9-13 11 13 21 3 19-16 16 14 28 12 16-6 10-14 18-4 15 9 20-1 11-15 20-10 27-24-37-17Z" />
      <path fill={rock} d="M471 211l48 12-9 14 16 36-4-34 30 22-7-31 36 43 14-23 20 18 32 18 16-6 10-14 18-4 15 9 20-1 9-5 32-9 37-35-50-11-94 11-41 9-46-6Z" />
      <path fill={rockLight} d="M642 249l19 30-4-18 20-32Zm54-14 18 28 8-40Zm51-7 14 20 12-26z" />
      <path fill={turf} d="M468 202q4-20 25-22-2-16 19-14l13-62 14 45 8-27 16 66 187-7 17-59 12-36 13 76q17-7 18 15 17-3 17 11 26 10 1 26l-19 11-41 15-31-2-54 16-37-6-29-6-29 3-46-6-38-13-30-1-20-9z" />
      <path fill={leaf} d="M460 202q6-14 26-10 1-16 17-16 20-20 41-3l12 18 199-3q9-22 26-15 24-17 39 5 13-6 23 8 3 6-18 11l-65 23-64 11-82-4-43-5-74-14z" />
      <path fill={moss} d="M472 200l50-12 262 1 28 10-117 28-116-9Z" />
      <path fill="none" stroke={leaf} strokeWidth="4" strokeLinecap="round" d="M484 204q6 29 3 34m89-13q-11 9-2 30m201-37q-14 20 4 34m-33-27-4 21m-100-17q-18 16-15 34m73-28q-6 10 3 22" />
      <path fill={night ? '#e5976b' : '#fff3b9'} d="M633 197q-2 7 25 15l-56 9 42 4 39-10q13-5-23-16Z" />
      <path fill={night ? '#63a1c6' : '#83e2e4'} d="M518 191l29 10q-9 10-43 10l3 32-5 57h24l4-82q101-18 8-26Z" />
      <path fill="none" stroke={night ? '#93d0cb' : '#edfae4'} strokeWidth="3" strokeLinecap="round" d="M552 197q25 10-39 16l-4 59m16-52-2 34" />
      <ClockTower night={night} />
      <g stroke={rock} fill="none" strokeWidth="3.5">
        <path d="M694 199v17m22-19v16m22-18v16m22-20v15m21-20v15m19-19v14m-110 8 49-4 65-14m-112 26 49-6 57-12" />
        <path d="M500 178v17m18-20v17m19-19v15m-40-3 43-6" />
      </g>
      <path stroke={rock} strokeWidth="3" fill="#db342e" d="M571 204v-22a11 11 0 0 1 22 0v22Z" />
      <path fill={rock} d="M568 203h28v5h-28zm8-22h12v3h-12z" />
      <path fill="#ffdea0" d="M577 188h10v8h-10z" />
      <path fill={fluff} d="M0 202q42-37 102 0 28-17 63 18 27 2 48 20 21-37 47-37 41-46 91 6 37-12 47 36 14-20 52-3 4-25 50-14 20 4 26 31 20-9 40 12 18-12 45 32h66q5-41 48-44 5-17 37-13 8-34 58-25 4-56 80-67v150H0Z" />
      <path fill={cloud} d="M0 220q50-31 96 7 39-12 65 6 26-2 54 20 9-35 56-23 47-45 83-10 32 0 35 44 26-23 73-2 7-28 38-23 18 2 25 31 34-17 67 35h90q23-50 70-37 32-44 83-20 25-70 70-57v116H0Z" />
      <path fill={front} opacity=".66" d="M0 243q50-24 78 13 70-25 93 26 62-29 99 14 23-29 73-13 25-45 64-14 44-6 62 31H0zM732 300q31-23 70-23 26-53 98-45v68Z" />
    </>
  );
}
