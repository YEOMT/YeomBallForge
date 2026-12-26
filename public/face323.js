import {partImage,resolveBallVisual} from './visual-assets.js';

// Masks in 256px core coordinates. The side knots, cap, cheeks and seams
// remain on the original core. Only replace eyes and mouth after decoding.
const masks={
  sig_tagbomb:{
    base:[128,148,'M63 115 Q67 105 77 101 Q124 94 157 98 Q175 85 191 108 L181 109 L175 143 Q168 152 162 163 Q159 201 129 201 Q104 201 95 166 Q75 165 77 122 Z'],
    awaken:[126,146,'M56 115 Q62 102 74 95 Q117 92 152 94 Q176 81 194 105 L185 108 Q180 145 165 153 Q157 205 126 202 Q99 205 89 162 Q69 156 71 121 Z'],
    transcend:[126,141,'M60 106 Q64 95 75 89 Q112 81 154 85 Q175 68 192 97 L179 101 Q176 144 163 146 Q156 201 126 201 Q98 200 89 154 Q69 150 73 111 Z']
  },
  sig_baseball:{
    base:[126,133,'M67 102 L76 83 L126 95 L180 81 L189 101 L181 107 Q186 143 158 150 L155 162 L115 170 Q107 190 82 182 Q64 173 74 154 L85 146 Q66 138 71 106 Z'],
    awaken:[126,135,'M61 103 L71 79 Q126 76 186 79 L194 103 L185 109 L187 152 L155 157 L156 165 L116 175 Q106 196 82 187 Q61 178 72 155 L66 150 L71 110 Z'],
    transcend:[126,135,'M61 103 L71 79 Q126 76 186 79 L194 103 L185 109 L187 152 L155 157 L156 165 L116 175 Q106 196 82 187 Q61 178 72 155 L66 150 L71 110 Z']
  }
};
const paths=new Map();
// The resting raised brow crosses the bottom stripe of the scarf. Restore
// just that narrow fabric edge before painting a different expression.
const scarfEdge={
  base:'M65 102 Q127 87 188 94 L190 101 Q128 96 65 106 Z',
  awaken:'M60 93 Q125 83 190 91 L191 98 Q123 91 60 100 Z',
  transcend:'M64 87 Q124 75 187 80 L189 89 Q130 81 64 93 Z'
};
function mask(shape){
  if(!paths.has(shape))paths.set(shape,new Path2D(shape));
  return paths.get(shape);
}
export function face323(c,b,key,r){
  const stages=masks[b.classId];
  if(!stages||!(r>0))return false;
  const image=partImage(b,key);
  if(!image)return false;
  const {stage,anchors}=resolveBallVisual(b);
  const [cx,cy,shape]=stages[stage];
  const tag=b.classId==='sig_tagbomb';
  const [, ,w,h]=anchors[key].bounds;
  const size=Math.min((tag?117:106)/w,98/h);
  c.save();
  try{
    c.scale(r/92,r/92);c.translate(-128,-128);
    c.fillStyle=tag?'#ff946d':'#faf0de';
    c.fill(mask(shape));
    if(tag){
      c.fillStyle='#dd0028';
      c.fill(mask(scarfEdge[stage]));
    }
    c.drawImage(image,cx-size/2,cy-size/2,size,size);
  }finally{c.restore()}
  return true;
}
