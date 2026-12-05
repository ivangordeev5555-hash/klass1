// Фоновая проверка расписания 7А. Запускается GitHub Actions, шлёт пуш через ntfy.sh при изменениях.
import fs from 'node:fs';
const ID='12TftYl3NkBI4bHiD1eRSNYWHV10GMkoqOq_z1BFFzv8',GRADE='7',LETTER='А',EXTRA=['Лист73','Лист74'];
const TOPIC=process.env.NTFY_TOPIC,STATE='state.json';
const p2=n=>String(n).padStart(2,'0'),f=m=>p2(Math.floor(m/60))+':'+p2(m%60);
const DN=['ВОСКРЕСЕНЬЕ','ПОНЕДЕЛЬНИК','ВТОРНИК','СРЕДА','ЧЕТВЕРГ','ПЯТНИЦА','СУББОТА'];
const DS=['ВС','ПН','ВТ','СР','ЧТ','ПТ','СБ'];

function csv(t){const r=[];let row=[],c='',q=false;
  for(let i=0;i<t.length;i++){const ch=t[i];
    if(q){if(ch=='"'){if(t[i+1]=='"'){c+='"';i++}else q=false}else c+=ch}
    else if(ch=='"')q=true;else if(ch==','){row.push(c);c=''}
    else if(ch=='\n'||ch=='\r'){if(ch=='\r'&&t[i+1]=='\n')i++;row.push(c);r.push(row);row=[];c=''}
    else c+=ch}
  if(c||row.length){row.push(c);r.push(row)}return r}
const TR=/(\d{1,2})[.:](\d{2})\s*[-–—]\s*(\d{1,2})[.:](\d{2})/;
const HD=/^\s*\d{1,2}\s*[А-ЯA-Z]\s*$/i;
const MY=new RegExp('^\\s*'+GRADE+'\\s*['+LETTER+'A]\\s*$','i');
function parse(rows){
  const blocks=[];let cur=null,col=-1;
  rows.forEach((r,i)=>{
    const t=r[1]&&r[1].match(TR);
    if(!t){const m=r.findIndex(c=>MY.test(c));
      if(m>=0){cur=[];blocks.push(cur);col=m;return}
      if(r.some(c=>HD.test(c)))cur=null;return}
    if(!cur)return;
    const s=(r[col]||'').trim();
    if(s)cur.push({s,t:((rows[i+1]||[])[col]||'').trim(),a:+t[1]*60+ +t[2],b:+t[3]*60+ +t[4]});
  });
  return{label:((rows[0]||[])[0]||(rows[0]||[])[1]||'').trim().toUpperCase(),blocks};
}
async function tab(name){
  try{const r=await fetch('https://docs.google.com/spreadsheets/d/'+ID+'/gviz/tq?tqx=out:csv&sheet='+encodeURIComponent(name));
    if(!r.ok)return null;const t=await r.text();return t.trim()[0]=='<'?null:t}catch(e){return null}
}
async function loadDay(d){
  const wd=d.getDay(),dn=p2(d.getDate())+'.'+p2(d.getMonth()+1);
  for(const n of [dn,...EXTRA]){
    const t=await tab(n);if(!t)continue;
    const x=parse(csv(t));if(!x.blocks.length)continue;
    if(n===dn||x.label.startsWith(DN[wd]))return x.blocks[0];
  }
  const t=await tab('7');
  return t?(parse(csv(t)).blocks[wd-1]||[]):[];
}
function diff(o,c){
  const om=new Map(o.map(x=>[x[0],x])),cm=new Map(c.map(x=>[x[0],x])),r=[];
  cm.forEach((x,a)=>{const y=om.get(a);
    if(!y)r.push(f(a)+' добавлен '+x[1]);
    else if(y[1]!==x[1])r.push(f(a)+' '+y[1]+' → '+x[1]);
    else if(y[2]!==x[2])r.push(f(a)+' '+x[1]+': другой учитель')});
  om.forEach((y,a)=>{if(!cm.has(a))r.push(f(a)+' '+y[1]+' отменён')});
  return r.length>3?r.slice(0,3).join('; ')+' и ещё '+(r.length-3):r.join('; ');
}
let old={};try{old=JSON.parse(fs.readFileSync(STATE,'utf8'))}catch(e){}
const now={},msgs=[];
const d=new Date();
for(let i=0;i<5&&Object.keys(now).length<3;i++){
  if(d.getDay()%6){
    const key=p2(d.getDate())+'.'+p2(d.getMonth()+1),l=await loadDay(new Date(d));
    if(l.length){
      const cur=l.map(x=>[x.a,x.s,x.t]);now[key]=cur;
      if(old[key]&&JSON.stringify(old[key])!==JSON.stringify(cur))msgs.push(DS[d.getDay()]+' '+key+': '+diff(old[key],cur));
    }else if(old[key])now[key]=old[key];
  }
  d.setDate(d.getDate()+1);
}
fs.writeFileSync(STATE,JSON.stringify(now));
if(msgs.length){
  console.log(msgs.join('\n'));
  if(TOPIC)await fetch('https://ntfy.sh/',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({topic:TOPIC,title:'Новое расписание 7А',message:msgs.join('\n'),priority:4,tags:['calendar']})});
}else console.log('Без изменений');
