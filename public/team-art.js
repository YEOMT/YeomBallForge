// Approved Work backgrounds are optional. No HTTP probes for unapproved
// images. After checking the delivery, add its slot id to approved below.
const paths=Object.freeze({
  opening:'team-clash-opening.webp',
  teamLobby:'black-white-lobby.webp',
  teamResults:'black-white-victory.webp'
});
const approved=new Set([]);
const tried=new Set();

export function loadTeamArt(id){
  if(!approved.has(id)||tried.has(id)||!Object.hasOwn(paths,id)||typeof Image==='undefined')return;
  tried.add(id);
  const image=new Image();
  image.decoding='async';image.fetchPriority='low';
  image.onload=()=>{
    if(image.naturalWidth!==1920||image.naturalHeight!==1080)return;
    const root=document.documentElement;
    root.style.setProperty('--bw-'+id,'url("'+image.src+'")');
    root.classList.add('has-bw-'+id);
  };
  image.src=new URL('./assets/ui/'+paths[id],import.meta.url).href;
}
