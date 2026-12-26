// Original vector masters for THE FIFTY. All coordinates are in the same
// 240-unit square, centred at 120. Keep the empty margin when rasterising:
// handles, hinges and the embedded knife have non-central runtime anchors.
import {mkdirSync, writeFileSync} from 'node:fs';

const ink='#1b112b', blue='#79dbff', mint='#44dfc9', violet='#de6aff',
  pink='#ff57b5', red='#ff403d', gold='#ffcf43', fire='#ff7a26', snow='#fff',
  steel='url(#steel)', brass='url(#brass)', iron='url(#iron)', wood='url(#wood)';
const metals={
  steel:['#fbffff','#adf4ff','#83aad8','#455286'],
  brass:['#fff798','#ffcb39','#f88724','#ab4527'],
  iron:['#8795ad','#485774','#2e3055','#15142b'],
  wood:['#ffa35a','#c3542d','#81275a','#471a3e']
};
function lacquer(name,tones){
  // Hard stops give the cylinders a flat bevel and a bright reflected edge.
  const stops=[0,19,19,53,53,78,78,100].map((x,i)=>
    `<stop offset="${x}%" stop-color="${tones[i>>1]}"/>`);
  return `<linearGradient id="${name}" x2="0" y2="1">${stops.join('')}</linearGradient>`;
}
const art=new Map();
const root=new URL('masters/',import.meta.url);
function draw(id,...layers){
  if(art.has(id))throw Error('Duplicate '+id);
  const size=id.includes('domain_symbol')?1024:512;
  const body=layers.join('\n');
  const defs=Object.entries(metals).filter(([key])=>body.includes('url(#'+key+')'))
    .map(([key,t])=>lacquer(key,t)).join('\n');
  art.set(id,`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 240 240" stroke-linejoin="round" stroke-linecap="round">
${defs?'<defs>'+defs+'</defs>':''}
${body}
</svg>\n`);
}
const style=(f,s,w)=>`fill="${f}"`+(s?` stroke="${s}" stroke-width="${w}"`:'');
const path=(d,f,s=ink,w=6)=>`<path d="${d}" ${style(f,s,w)}/>`;
const fill=(d,f)=>path(d,f,null);
const line=(d,s,w)=>path(d,'none',s,w);
const disc=(x,y,r,f,s=ink,w=6)=>`<circle cx="${x}" cy="${y}" r="${r}" ${style(f,s,w)}/>`;
const box=(x,y,a,b,r,f,s=ink,w=6)=>`<rect x="${x}" y="${y}" width="${a}" height="${b}" rx="${r}" ${style(f,s,w)}/>`;
const group=(tf,...children)=>`<g transform="${tf}">${children.join('')}</g>`;
const turn=(a,...p)=>group(`rotate(${a} 120 120)`,...p);
const place=(x,y,z,a,...p)=>group(`translate(${x} ${y}) rotate(${a}) scale(${z}) translate(-120 -120)`,...p);
const pair=(...p)=>p.join('')+group('translate(240 0) scale(-1 1)',...p);
const spin=(n,...p)=>Array.from({length:n},(_,i)=>turn(360*i/n,...p)).join('');
const glint=(x,y,n,f=snow)=>group(`translate(${x} ${y}) scale(${n})`,fill('M0 -1 Q.08 -.08 .88 0 Q.1 .12 0 1 Q-.09 .12 -.88 0 Q-.1 -.1 0 -1',f));
function gem(x,y,r,col){
  return disc(x,y,r,col,ink,r*.18)+line(`M${x-r*.5} ${y-r*.35} l${r*.34} ${-r*.2}`,snow,r*.22);
}
function ray(d,col,edge=ink){
  return path(d,col,edge,5)+line(d,snow,1.6);
}
function ring(color,n,d){
  return disc(120,120,93,'none',ink,10)+disc(120,120,93,'none',color,5)
    +spin(n,path(d,color,ink,3));
}
function emblem(id,color,...artwork){
  draw(id,ring(color,8,'M111 28 L120 17 L129 28 L120 38 Z'),
    spin(4,line('M135 38 Q155 40 167 52 M172 57 l3 2',color,3)),...artwork);
}

// Iai: bright porcelain edges against a black ink stroke. Keep the long
// cut on the same diagonal as the waiting nick, reversing the second cut.
draw('iai_eye',path('M20 147 Q92 131 217 72 L201 123 Q135 191 57 145 Z',blue,ink,10),
  fill('M65 140 L198 95 Q176 148 108 150 Z',snow),
  path('M92 134 L147 113 Q151 159 124 159 Q98 159 92 134','#0583ff'),
  disc(123,135,12,ink),disc(132,121,9,snow,null),line('M23 124 Q85 109 162 75',ink,10),
  glint(191,94,30));
draw('iai_blade',path('M72 108 Q165 112 221 84 Q207 123 74 135 Z',steel),
  fill('M79 115 Q150 117 214 92 Q179 120 79 127 Z',snow),
  box(19,107,60,26,8,iron),line('M32 112 l9 16 l9 -16 l9 16 l9 -16',blue,4),
  box(68,89,15,63,7,brass),box(17.5,107,10,25,4,brass,ink,5),glint(173,103,16));
draw('iai_draw',path('M21 144 Q75 23 181 60 Q225 79 218 126 Q201 180 75 196 Q199 150 163 112 Q124 75 21 144 Z','#1664cb'),
  fill('M30 132 C103 38 197 45 217 109 Q217 156 107 186 Q210 140 174 104 Q133 63 30 132',blue),
  fill('M46 116 Q139 13 209 94 Q220 121 187 145 Q217 93 149 77 Q111 67 46 116',snow),
  line('M63 160 Q131 111 146 131 M112 50 Q148 34 180 42',blue,6),glint(194,97,24));
draw('iai_notch',path('M30 211 L93 133 L87 129 L209 29 L131 118 L146 111 Z',snow,'#16325b',6),
  fill('M64 145 L105 87 L94 117 Z M175 119 L201 87 L195 109 Z',blue),glint(132,110,22));
draw('iai_cut',path('M19 219 L65 154 L42 162 L113 105 L86 113 L217 21 L168 84 L196 72 L113 155 L120 128 Z',ink,blue,5),
  fill('M20 220 L108 110 L100 124 L220 20 L126 122 L143 120 Z',snow),
  fill('M88 76 L53 30 L99 63 Z M162 153 L201 166 L191 172 Z M112 185 L100 219 L121 193 Z',blue),glint(120,122,38));
draw('iai_second',spin(2,path('M27 32 Q70 155 209 192 Q103 190 74 156 Q32 113 27 32',blue,ink,4),
  fill('M34 59 Q67 150 179 187 Q70 177 34 59',snow)),glint(124,122,35,blue));
draw('iai_pip',path('M120 20 L192 120 L120 220 L48 120 Z',blue,ink,11),
  fill('M120 50 L173 120 L120 191 L66 120 Z',snow),
  fill('M120 120 L178 120 L120 200 L59 120 Z','#208be5'),fill('M120 63 V187 L87 120 Z','#a8fffa'),
  glint(97,84,21));
draw('iai_ready',disc(120,120,91,'none',blue,11),
  spin(4,path('M78 54 Q120 11 162 54 L142 84 L98 84 Z',brass),
    line('M105 55 L120 46 L135 55',snow,5)),
  disc(120,120,53,iron,gold,9),box(107,82,26,76,12,blue),glint(176,51,34));
draw('iai_rift',path('M20 103 L74 111 L51 86 L127 101 L104 73 L220 120 L98 170 L124 145 L43 162 L67 135 L22 132 L113 120 Z',ink,blue,5),
  fill('M39 116 L133 113 L101 100 L222 120 L120 136 L145 125 L43 123 Z',snow),glint(165,118,32));
draw('iai_sheath',spin(4,path('M103 98 L120 18 L137 98 L120 120 Z',blue,ink,4)),
  turn(45,spin(4,fill('M109 103 L120 51 L131 103 L120 124 Z',snow))),
  glint(120,120,86),disc(120,120,17,snow,null));
draw('iai_aura',spin(3,path('M21 127 Q14 26 144 22 Q67 40 43 103 L39 78 Z',blue,'#124586',4),
  fill('M29 83 Q56 31 125 25 Q60 44 29 83',snow),line('M48 108 Q51 91 60 84',blue,4),glint(73,40,15)));
emblem('iai_domain_symbol_A',blue,spin(2,
  ray('M52 52 L121 104 L188 51 L161 90 L120 118 L74 87 Z',blue),
  line('M60 91 L81 106 M155 99 L174 83',snow,4)));
emblem('iai_domain_symbol_B',blue,turn(-25,spin(2,
  path('M43 113 Q81 28 174 73 Q132 130 77 108 L93 86 Z',blue),
  line('M45 112 Q100 75 149 79 M90 89 L78 79 M118 82 L129 93',snow,6),
  line('M169 99 L189 79 M181 112 L198 104',blue,5))));
draw('iai_ultimate_overlay',spin(2,
  path('M32 79 L61 101 L51 87 L111 116 L69 124 L86 142 L24 136 L42 120 L20 120 Z',ink,blue,4),
  fill('M19 113 L69 108 L63 116 L117 118 L57 124 L60 114 Z',snow),
  fill('M45 66 L69 75 L79 87 Z M19 152 L45 149 L59 159 Z',ink)));

// Siege. The silver trunnion at [36,120] belongs to the mount. It stays
// fixed relative to the face while the bore elevates or recoils.
const axle=disc(36,120,18,brass,ink,5)+disc(36,120,8,steel,ink,4);
function barrel(y,s=1){
  return group(`translate(0 ${y}) scale(1 ${s}) translate(0 -120)`,
    box(36,97,171,46,9,iron),box(76,95,23,50,3,brass),
    box(168,92,50,56,8,iron),box(182,92,14,56,3,brass),
    line('M109 108 H156',snow,4),line('M217 107 V133',ink,8));
}
draw('siege_barrel',barrel(120),path('M35 78 H75 L88 99 V141 L75 162 H35 Z',brass),
  line('M46 87 H71',snow,5),axle);
draw('siege_twin',barrel(95,.78),barrel(145,.78),
  box(31,70,44,100,11,iron),line('M41 80 H64 M41 160 H64',gold,7),
  box(110,73,23,94,6,brass),axle);
draw('siege_rail',box(33,66,65,108,12,iron),box(71,86,134,68,7,brass),
  line('M66 120 H215','#fff5ad',15),line('M93 120 H219',snow,6),
  pairRails(),axle,gem(68,120,11,red));
function pairRails(){
  const fin=path('M62 68 L109 68 L124 80 L197 80 L204 68 L220 68 V105 H60 Z',brass)
    +line('M124 93 H195 M75 78 L83 93 M96 78 L104 93',ink,7);
  return fin+group('translate(0 240) scale(1 -1)',fin);
}
draw('siege_shell',path('M40 68 H127 Q181 68 218 120 Q181 172 127 172 H40 Z',brass,ink,9),
  box(21,62,34,116,9,brass,ink,8),box(96,67,23,106,3,iron),
  line('M135 84 Q160 84 176 98',snow,10),disc(144,130,7,'#a44026',null));
draw('siege_mortar',path('M48 56 H137 Q198 56 219 120 Q198 184 137 184 H48 Z',iron,ink,9),
  box(23,48,43,144,8,iron,ink,8),box(77,54,25,132,4,red,ink,5),
  line('M112 78 Q156 67 177 89',snow,11),line('M185 98 l4 6',snow,5),
  line('M79 65 H96','#ffcc98',5));
draw('siege_sight',spin(4,
  line('M58 49 A94 94 0 0 1 182 49 M76 68 A68 68 0 0 1 164 68 M96 84 A43 43 0 0 1 144 84','#501432',11),
  line('M58 49 A94 94 0 0 1 182 49 M76 68 A68 68 0 0 1 164 68 M96 84 A43 43 0 0 1 144 84',red,7),
  path('M107 17 H133 L120 40 Z',snow,red,4)));
draw('siege_flash',path('M20 120 L38 95 L29 43 L82 85 L154 50 L142 93 L220 120 L149 143 L158 184 L74 153 L33 197 L39 143 Z',fire,'#ba282c',6),
  fill('M22 120 L52 87 L87 102 L124 85 L109 110 L207 120 L118 135 L131 158 L65 135 L47 152 Z',gold),
  fill('M23 120 L58 104 L155 120 L58 134 Z',snow));
draw('siege_burst',spin(7,
  path('M79 41 L106 49 L121 22 L134 47 L158 43 L145 69 L120 93 L97 66 Z',fire,'#b22a29',5),
  fill('M96 53 L117 64 L122 39 L131 62 L144 58 L126 89 L110 86 Z',gold)),
  disc(120,120,61,brass,'#ff9e28',6),glint(120,120,83));
draw('siege_crater',spin(5,
  path('M71 68 Q98 50 128 57 L121 42 L157 60 L146 75 Q100 60 75 89 Z',wood),
  path('M87 47 L81 32 L105 36 L99 48 Z','#cf6545'),
  line('M137 86 L121 71 L127 61 L109 53',ink,7)));
draw('siege_bunker',turn(45,spin(4,
  path('M62 53 L79 32 L120 20 L161 32 L178 53 L150 66 L120 57 L90 66 Z',brass),
  path('M98 37 L120 31 L142 37 L120 51 Z','#b2db50',ink,4),
  line('M82 43 L76 51 M158 43 L164 51',snow,6))));
draw('siege_aura',ring(gold,12,'M105 37 L107 17 L133 17 L135 37 Z'),
  spin(12,gem(120,32,7,steel)));
const wheel=disc(120,120,27,iron)+gem(120,120,13,brass);
emblem('siege_domain_symbol_A',gold,path('M48 132 L74 111 H151 L177 137 L161 154 H60 Z',brass),
  path('M91 112 L142 67 L159 88 L131 114 Z',iron),
  line('M140 63 Q177 36 198 110',gold,8),glint(194,107,16),
  ...[65,100,140,175].map(x=>place(x,151,.74,0,wheel)));
emblem('siege_domain_symbol_B',gold,box(63,68,114,113,11,'none',gold,13),
  box(72,117,97,44,8,brass),path('M90 120 Q90 64 145 96 L173 80 L182 105 L143 119 Z',iron),
  line('M103 142 H136',ink,9),...[[63,68],[177,68],[63,181],[177,181]].map(([x,y])=>gem(x,y,11,steel)));
draw('siege_ultimate_overlay',path('M73 143 L47 52 L87 83 L106 19 L135 70 L186 35 L166 96 L191 82 L162 158 Z',fire,'#ce2b33'),
  fill('M84 146 L73 95 L101 121 L112 54 L130 94 L160 79 L139 139 Z',gold),
  place(118,151,.7,90,path('M37 67 H133 Q192 67 220 120 Q192 173 133 173 H37 Z',iron,ink,9),
    box(68,63,24,114,4,brass),line('M118 82 Q166 79 188 111',snow,9)),
  pair(fill('M48 160 L37 116 L57 129 L66 181 Z',gold)));

// Angler: bamboo, knotted vermilion float and a cobalt deep-sea fish.
const rod=line('M44 120 Q164 42 216 130',ink,19)
  +line('M44 120 Q164 42 216 130',gold,10)
  +line('M71 100 l6 11 M128 79 l2 12 M179 87 l-6 10',ink,7)
  +box(19,106,50,28,9,wood)
  +line('M31 109 V130 M52 109 V130',gold,5)
  +disc(213,136,9,'none',ink,6);
draw('angler_rod',rod);
const reel=disc(120,120,92,fire,ink,10)+disc(120,120,65,'#092e4b',ink,7)
  +spin(4,box(107,53,26,61,6,fire,ink,4),line('M116 64 V90',gold,5))
  +gem(120,120,30,brass)+line('M61 67 Q83 39 123 39','#ffd595',10)
  +gem(174,176,25,steel);
draw('angler_reel',reel);
draw('angler_hook',path('M34 67 H157 C231 67 240 183 156 201 Q97 214 75 156 L54 165 L70 100 L122 152 L100 151 Q146 210 184 150 Q200 97 154 96 H34 Z',steel,ink,9),
  line('M90 80 H157 Q215 83 195 150',snow,8),
  disc(50,81,28,'none',ink,17),disc(50,81,28,'none',steel,9),gem(103,82,37,red));
const harpoon=box(21,107,131,26,7,wood)
  +line('M47 103 V136 M70 103 V136',mint,8)
  +path('M94 45 L220 120 L94 194 L114 149 L83 171 Q62 174 64 139 L76 150 L105 128 L120 120 Z',steel,ink,8)
  +fill('M119 75 L209 120 H135 Z',snow)+fill('M135 120 L209 120 L115 171 Z','#4464b0')
  +gem(141,120,14,mint);
draw('angler_harpoon',harpoon);
draw('angler_float',box(109,20,22,200,8,brass,ink,8),
  path('M120 43 C170 43 171 117 168 135 Q165 179 120 198 Q75 179 72 135 C69 117 70 43 120 43 Z',steel,ink,9),
  path('M72 114 Q70 46 120 44 Q169 46 168 114 Z',red,ink,9),
  fill('M154 72 Q163 91 163 109 H82 Q142 107 154 72','#b61446'),
  line('M93 92 Q95 68 112 66',snow,10));
draw('angler_tension',pair(
  path('M85 62 L51 115 H91 L46 188 L55 137 H20 L53 62 Z',gold,ink,7),
  fill('M53 116 L76 68 H60 L34 101 Z',snow)),
  line('M120 55 V116 M120 146 V152',ink,22),line('M120 55 V116 M120 146 V152',red,13));
draw('angler_pull',path('M21 40 Q108 46 218 120 Q105 198 21 201 Q93 151 98 120 Q83 75 21 40 Z',mint,'#063978',7),
  fill('M65 57 L199 120 L59 187 L140 120 Z',snow),
  line('M27 101 L58 120 L27 139',blue,13));
const splash=path('M109 201 C58 194 54 170 21 151 Q25 128 72 138 Q21 98 37 76 Q50 54 102 113 Q76 33 116 34 Q138 32 143 114 Q186 45 201 85 Q209 104 175 143 Q215 129 219 155 Q192 166 171 196 Z','#157ec7','#062c60',7)
  +fill('M106 185 Q45 145 89 159 Q46 89 63 93 Q85 105 114 150 Q94 43 119 57 Q134 99 129 152 Q207 61 162 157 Q189 142 175 167 L152 185 Z',mint)
  +fill('M118 189 L80 156 L115 169 L121 109 L130 161 L167 133 L150 181 Z',snow)
  +gem(69,43,15,blue)+gem(167,59,12,mint)+glint(121,148,24);
draw('angler_splash',splash);
draw('angler_fish',path('M74 91 L69 44 L99 58 L117 25 L145 64 Q191 67 218 122 L179 115 L150 142 L211 151 Q162 219 79 177 L44 201 L51 151 L20 129 L31 94 L20 60 Z','#12589e',ink,8),
  fill('M63 94 L80 76 L111 81 Q164 49 209 116 Q162 93 129 114 L119 169 L68 157 Z','#1baccb'),
  path('M143 122 L175 115 L170 142 L159 130 L151 147 Z M179 148 L188 134 L193 150 Z',snow,ink,3),
  path('M98 131 L47 122 L27 169 L76 169 Z','#123c79'),
  path('M107 98 L153 91 Q151 132 116 121 Z',gold,ink,6),
  disc(131,110,7,ink),fill('M122 176 Q161 182 193 159 Q168 191 122 186',mint),
  line('M74 99 Q83 95 93 93',snow,7),glint(123,101,9));
draw('angler_chain',turn(-10,
  box(28,71,184,98,43,'none',ink,27),box(28,71,184,98,43,'none','#238fbc',16),
  line('M35 104 Q46 71 81 71 H168 M157 169 H128',snow,7)),
  box(17,115,73,27,13,steel,ink,5),box(150,98,73,27,13,steel,ink,5));
const wave=path('M62 153 Q92 95 143 128 Q119 131 131 144 Q147 154 172 136 Q149 190 110 167 Q92 146 62 153 Z',mint,'#11345c',5)
  +line('M83 138 Q101 122 122 127 M130 156 Q144 161 155 154',snow,6);
draw('angler_aura',spin(3,
  path('M27 120 Q11 24 130 22 Q80 44 89 73 Q57 73 63 55 Q44 64 27 120 Z',mint,'#184789',5),
  line('M42 71 Q57 39 104 31',snow,5),
  gem(111,43,12,blue),gem(133,54,7,mint)));
emblem('angler_domain_symbol_A',mint,place(112,107,.78,-36,harpoon),wave);
emblem('angler_domain_symbol_B',mint,place(113,105,.79,-25,rod),place(79,154,.27,0,reel),
  line('M190 84 Q183 129 146 154',snow,7),disc(141,159,19,'none',mint,10));
draw('angler_ultimate_overlay',turn(-18,spin(2,
  path('M24 124 Q33 21 162 30 Q176 41 162 49 Q109 32 78 72 Q133 46 151 77 Q86 53 24 124 Z',blue,'#094673',4))),
  path('M114 152 Q102 119 78 117 Q43 112 53 57 Q101 56 129 96 Q157 42 206 67 Q192 107 167 114 Q139 125 146 161 Z','#0764bd',ink,6),
  fill('M129 108 Q116 83 70 73 Q88 94 131 119 Q144 87 191 72 Q163 66 129 108',mint),
  place(119,164,1.13,0,wave),glint(72,78,18));

// Bido. A diamond cross-section distinguishes the returning projectiles
// from the curved sword, even when only a few pixels wide.
const handle=box(40,103,78,34,6,'#9335c1',ink,8)
  +line('M65 108 L76 132 M84 108 L95 132','#ffa2ff',6)
  +disc(40,120,18,'none',ink,12)+disc(40,120,18,'none',violet,5);
function blade(color=snow){
  return path('M84 120 L126 68 L219 120 L126 172 Z',color,ink,8)
    +fill('M126 78 L126 120 L94 120 Z','#c9d7ff')
    +fill('M94 120 H205 L126 163 Z','#8582d8')
    +fill('M126 119 V162 L95 120 Z','#553ca7')
    +fill('M126 78 L205 120 L126 103 Z',snow);
}
draw('bido_knife',handle,blade(),gem(128,120,14,violet));
draw('bido_stuck',group('translate(9 0)',handle),
  path('M90 120 L143 66 L209 96 L209 144 L143 174 Z',steel,ink,7),
  fill('M141 78 L201 104 L198 117 H107 Z',snow),
  line('M187 34 L179 66 L208 89 L193 120 L213 143 L187 165 L195 198 M188 77 L157 65 L147 35 M198 159 L164 188 L163 206',ink,10),
  line('M201 66 L211 90 L202 120 L218 143 L197 162',violet,7));
draw('bido_armed',path('M23 120 L89 41 L219 120 L89 199 Z L81 120 L95 165 L173 120 L95 75 L52 120 Z',pink,ink,6),
  line('M57 103 L91 57 L192 120 L91 182 L57 134',snow,6),
  glint(93,53,32),glint(125,161,21));
const tail=fill('M19 78 L119 102 L93 120 L127 141 L19 162 L70 120 Z',violet)
  +fill('M22 112 L119 118 L20 132 L64 121 Z',snow);
draw('bido_recall',tail,blade(steel),path('M140 87 L105 120 L140 153 L127 120 Z','#8c2aff',ink,4),
  glint(148,98,22));
draw('bido_hub',spin(4,
  path('M104 19 H136 V56 H157 L120 93 L83 56 H104 Z',violet,ink,6),
  fill('M120 23 L128 62 L140 62 L120 82 L100 62 L112 62 Z',snow)));
draw('bido_cut',pairSparks(),glint(145,92,29));
function pairSparks(){
  const slash=path('M26 187 L97 103 L85 93 L103 96 L161 33 L116 103 L137 123 L107 115 Z',steel,violet,5)
    +fill('M40 169 L109 98 L104 112 Z',snow);
  return slash+group('translate(53 20)',slash);
}
draw('bido_bleed',path('M120 20 C113 63 47 102 51 153 A69 66 0 0 0 189 152 C191 105 134 67 120 20 Z','#de154a',ink,10),
  fill('M61 151 Q67 199 121 209 Q177 204 180 149 Q144 198 61 151','#9f0d51'),
  line('M78 139 Q79 121 105 99',snow,14),disc(77,155,6,snow,null));
draw('bido_reverse',fill('M34 95 L21 50 L88 79 L47 64 L93 71 L130 106 Z M213 151 L212 184 L150 165 L175 177 L111 149 Z','#7060ff'),
  spin(2,path('M19 120 L80 80 L119 120 L80 160 Z',steel,ink,6),fill('M34 120 L80 91 V120 Z',snow)),
  gem(120,120,20,'#635aea'));
draw('bido_echo','<g opacity=".72">',tail,blade('#e6bbff'),
  fill('M103 119 L129 90 L193 119 L129 118 L129 151 Z','#d9acff'),
  line('M36 74 L102 86 M42 164 L106 155',pink,7),'</g>');
draw('bido_finish',...[-29,0,29].map(a=>group(`rotate(${a} 198 120)`,
  path('M27 120 L89 103 L211 120 L89 137 Z',snow,'#c940bd',6),
  fill('M39 120 L100 113 L184 120 Z','#97f3ff'))),glint(192,120,34));
draw('bido_aura',disc(120,120,85,'none',violet,9),
  spin(12,path('M112 57 L106 39 L120 19 L133 40 Z',pink,ink,4),
    fill('M118 47 L120 24 L125 39 Z',snow)));
emblem('bido_domain_symbol_A',violet,...[-78,-45,-15,15,45,78].map(a=>
  group(`rotate(${a} 120 147)`,place(120,99,.46,-90,handle,blade()))),
  path('M91 146 L120 124 L149 146 L120 177 Z',pink),gem(120,148,12,steel));
emblem('bido_domain_symbol_B',violet,
  turn(45,spin(4,path('M109 81 L73 74 L73 118 L95 118 L95 101 L124 104 Z','#8f44c7'),
    line('M86 92 L86 110',snow,6))),
  spin(2,path('M52 99 L77 69 L128 69 L143 56 L147 96 L103 87 L112 79 L81 79 Z',pink,ink,4)),
  gem(120,120,16,'#522666'));
draw('bido_ultimate_overlay',disc(120,120,86,'none','#dfdfff',8),
  spin(8,path('M120 18 L142 53 L120 92 L98 53 Z',steel,'#672491',5),
    fill('M120 24 V82 L109 53 Z',snow),glint(135,44,10)));

// Judge. No baked text. Verdict words are rendered with the HUD font.
const paper=path('M36 71 Q28 34 54 33 H180 Q200 34 194 64 L186 177 Q202 178 205 170 Q212 206 185 207 H68 Q50 207 51 184 L62 74 Z','#ffefce',ink,9)
  +path('M36 70 Q29 33 55 33 Q78 31 78 70 Z M80 206 Q104 201 103 169 H204 Q211 205 181 207 Z',brass)
  +line('M94 78 H167 M88 105 H144 M84 133 H157','#c37b50',8)
  +line('M71 86 L67 168',snow,8);
draw('judge_paper',paper);
draw('judge_seal',turn(-8,box(36,36,168,168,24,'#bc1c43',ink,9),
  box(53,53,134,134,14,'none',gold,9),
  path('M66 126 L123 69 H150 L66 154 Z M164 97 L98 163 H128 L164 127 Z',snow,null),
  glint(48,53,18)));
draw('judge_bench',path('M29 85 H211 L195 182 H45 Z',wood,ink,8),
  box(19,61,202,38,9,brass),box(29,169,182,22,5,brass),
  pair(line('M58 116 L63 155 M76 116 L79 155',gold,6)),
  path('M120 103 L150 134 L120 165 L90 134 Z',brass),
  gem(120,134,12,red),line('M37 68 H127',snow,5));
const haft=box(21,106,144,28,11,wood,ink,7)
  +box(18,98,30,44,8,brass)+box(86,103,20,34,4,brass);
function head(tone){
  return box(129,56,78,128,17,tone,ink,8)+box(120,98,95,44,7,brass)
    +box(115,41,106,34,8,tone,ink,7)+box(115,165,106,34,8,tone,ink,7)
    +line('M128 48 H188 M130 173 H154',snow,5);
}
draw('judge_gavel',haft,head(wood),gem(166,120,14,brass));
draw('judge_objection',spin(2,
  path('M39 39 H161 L89 108 L121 116 L39 198 Z','#d72446',ink,7),
  line('M55 158 V55 H120',gold,8),
  path('M20 95 L62 113 L40 113 L52 135 Z',blue,ink,3)),
  path('M195 19 L139 102 L166 99 L46 218 L101 134 L73 140 Z',snow,'#239fff',8),glint(117,120,45));
draw('judge_guilty',box(22,55,196,130,12,'none','#560e34',14),
  box(22,55,196,130,12,'none',red,9),box(34,68,172,104,6,'none','#ff6453',5),
  pair(path('M37 53 L51 37 L65 53 L51 68 Z',gold,ink,3)));
draw('judge_impact',spin(5,
  path('M85 74 L109 79 L120 21 L132 79 L154 74 L120 108 Z',brass),
  line('M114 74 L120 99',snow,5),
  path('M68 63 L70 34 L93 57 L87 69 Z',gold,ink,4)),glint(120,120,52));
draw('judge_bars',pair(box(43,46,27,151,6,brass),box(85,36,13,168,6,brass)),
  spin(2,box(28,39,184,27,5,brass),gem(53,52,9,steel),gem(187,52,9,steel)),
  path('M100 37 L120 19 L140 37 L120 56 Z',gold,ink,5));
draw('judge_hammer',spinWings(),haft,head(brass),
  path('M136 120 L166 93 L198 120 L166 147 Z',iron),gem(166,120,14,red),glint(190,54,21));
function spinWings(){
  const wing=path('M134 60 Q66 67 23 23 Q19 58 55 63 L32 64 Q48 87 67 83 L54 89 Q93 110 128 92 Z',steel)
    +line('M71 67 L109 79',snow,6);
  return wing+group('translate(0 240) scale(1 -1)',wing);
}
const scale=box(107,42,26,151,7,brass)+box(76,185,88,21,7,brass)
  +line('M53 99 L187 53',ink,26)+line('M53 99 L187 53',gold,15)+gem(120,76,19,red)
  +[[53,96],[187,50]].map(([x,y])=>group(`translate(${x} ${y})`,
    line('M-32 59 L0 0 L32 59',ink,12),line('M-32 59 L0 0 L32 59',gold,6),
    path('M-34 55 H34 Q26 86 0 86 Q-26 86 -34 55',brass),
    gem(0,0,10,brass))).join('');
draw('judge_scale',scale);
draw('judge_aura',disc(120,120,87,'none',gold,8),
  spin(4,path('M69 54 L75 26 L110 29 H130 L165 26 L171 54 L127 42 H113 Z',red,ink,4),
    gem(120,38,20,brass),glint(113,32,12)));
emblem('judge_domain_symbol_A',gold,
  place(94,110,.54,-15,paper),place(144,110,.54,12,paper),
  line('M138 141 L164 166',ink,21),line('M138 141 L164 166',gold,10),
  disc(116,125,29,'#9cdaf1',ink,9),line('M101 124 Q101 111 115 110',snow,6));
emblem('judge_domain_symbol_B',gold,
  box(62,65,116,111,10,wood),box(72,74,96,93,7,'none',gold,4),
  line('M120 74 V166 M73 120 H167',gold,4),
  place(119,116,.64,0,scale));
draw('judge_ultimate_overlay',disc(120,120,86,'none',gold,7),disc(120,120,67,'none','#fffcca',4),
  spin(12,place(120,37,.16,0,path('M120 21 L211 120 L120 219 L29 120 Z',brass))),
  pair(path('M78 22 L66 178 L74 215 L90 178 Z',gold,'#c35f2c',3),
    line('M78 82 V189',snow,5)),glint(120,49,32),glint(120,191,32));

if(art.size!==70)throw Error('Expected 50 parts and 20 effects');
mkdirSync(root,{recursive:true});
for(const [id,source] of art)writeFileSync(new URL(id+'.svg',root),source);
