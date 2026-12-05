import { listDefaultVoices } from './eleven.mjs';
const v = await listDefaultVoices();
for (const x of v) console.log([x.voice_id, x.name, x.category, JSON.stringify(x.labels), (x.description||'').slice(0,90)].join(' | '));
console.log('total', v.length);
