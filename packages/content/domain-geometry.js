// Shared by authority and Canvas. Coordinates are arena units, never pixels.
export function domainBounds(arena){const i=arena.inset??arena.bounds?.left??0;return arena.bounds??{left:i,top:i,right:arena.width-i,bottom:arena.height-i};}
const inside=(p,b)=>p.x>=b.left&&p.x<=b.right&&p.y>=b.top&&p.y<=b.bottom;
export function domainOwnerAt(domain,point){
  if(!domain||!inside(point,domain.bounds)||!domain.regions.length)return null;
  if(domain.mode==='duo')return domain.regions.find(r=>point.x>=r.left&&(r.rightClosed?point.x<=r.right:point.x<r.right)
    &&point.y>=r.top&&(r.bottomClosed?point.y<=r.bottom:point.y<r.bottom))?.ownerId??null;
  if(domain.regions.length===1)return domain.regions[0].ownerId;
  if(domain.mode!=='rumble')return domain.regions.find(r=>r.side===(point.x<(domain.bounds.left+domain.bounds.right)/2?'left':'right'))?.ownerId??null;
  let best=null,distance=Infinity;
  for(const r of domain.regions){const d=(point.x-r.anchor.x)**2+(point.y-r.anchor.y)**2;if(d<distance-1e-8||Math.abs(d-distance)<=1e-8&&(r.rank<(best?.rank??Infinity))){distance=d;best=r;}}
  return best?.ownerId??null;
}
function clip(poly,nx,ny,c){const result=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],da=a.x*nx+a.y*ny-c,db=b.x*nx+b.y*ny-c;if(da<=1e-8)result.push(a);if((da<=0)!==(db<=0)){const t=da/(da-db);result.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});}}return result;}
export function domainPolygon(domain,ownerId){
  const r=domain?.regions.find(r=>r.ownerId===ownerId);if(!r)return [];
  const b=domain.bounds;let polygon=[{x:b.left,y:b.top},{x:b.right,y:b.top},{x:b.right,y:b.bottom},{x:b.left,y:b.bottom}];
  if(domain.mode==='duo')return [{x:r.left,y:r.top},{x:r.right,y:r.top},{x:r.right,y:r.bottom},{x:r.left,y:r.bottom}];
  if(domain.regions.length===1)return polygon;
  if(domain.mode!=='rumble')return clip(polygon,r.side==='left'?1:-1,0,(r.side==='left'?1:-1)*(b.left+b.right)/2);
  for(const other of domain.regions){if(other===r)continue;const nx=other.anchor.x-r.anchor.x,ny=other.anchor.y-r.anchor.y;if(nx*nx+ny*ny<1e-16){if(other.rank<r.rank)return [];continue;}polygon=clip(polygon,nx,ny,(other.anchor.x**2+other.anchor.y**2-r.anchor.x**2-r.anchor.y**2)/2);if(!polygon.length)break;}return polygon;
}
export function domainContains(domain,owner,point){return domainOwnerAt(domain,point)===(typeof owner==='string'?owner:owner.id);}
export function distanceToDomainSegment(point,shape){const dx=shape.x2-shape.x,dy=shape.y2-shape.y,n=dx*dx+dy*dy,t=n?Math.max(0,Math.min(1,((point.x-shape.x)*dx+(point.y-shape.y)*dy)/n)):0;return Math.hypot(point.x-shape.x-dx*t,point.y-shape.y-dy*t);}
export function domainShapeContains(shape,point,radius=0){
  if(shape.segments)return shape.segments.some(segment=>distanceToDomainSegment(point,segment)<=segment.r+radius);
  if(shape.shape==='line')return distanceToDomainSegment(point,shape)<=shape.r+radius;
  const d=Math.hypot(point.x-shape.x,point.y-shape.y);if(d>shape.r+radius)return false;
  if(shape.shape==='sector'&&d<1e-8)return true;
  if(shape.shape==='ring')return d+radius>=shape.innerR;
  if(shape.shape==='sector'){const delta=Math.atan2(Math.sin(Math.atan2(point.y-shape.y,point.x-shape.x)-shape.angle),Math.cos(Math.atan2(point.y-shape.y,point.x-shape.x)-shape.angle));return Math.abs(delta)<=shape.halfAngle;}
  return true;
}
