// Explicit material/interaction policy for existing shots. Unknown attacks are
// deliberately not interactable. A visual hue or a profile name is not a tag.
const metal=['physical','metal','small','reflectable','cuttable','capturable','absorbable'];
const energy=['energy','small','reflectable','capturable','absorbable'];
const entries={
  crescent:metal,shard:metal,missile:metal,snipe:metal,
  shadow:energy,prism:energy,starcounter:energy,morphshot:energy,cardshot:energy,
  copybolt:energy,'copy-crescent':energy,'memory-bolt':energy,'mirror-return':energy,
  captured:energy,'triad-crescent':metal,'mythic-triad':metal,
  wave:['energy','reflectable','capturable','absorbable'],
  returnshield:['physical','metal','reflectable','capturable','absorbable','clashable'],
};
export const ATTACK_INTERACTIONS=Object.freeze(Object.fromEntries(Object.entries(entries).map(([k,v])=>[k,Object.freeze([...v])])));
export const attackTags=kind=>ATTACK_INTERACTIONS[kind]??Object.freeze([]);
