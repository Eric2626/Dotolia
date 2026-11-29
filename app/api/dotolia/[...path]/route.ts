import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../../chatgpt-auth";
export const dynamic = "force-dynamic";
const days = 30*24*60*60*1000;
const json = (x:unknown,status=200) => Response.json(x,{status,headers:{"Cache-Control":"no-store"}});
const categories = ["Carry","Mid","Offlane","Soft Support","Hard Support","Macro"];
const seed = [
 {id:"demo-1",title:"Last hit & creep equilibrium",category:"Carry",level:"Анхан",description:"Дайсны creep-ийг эцсийн цохилтоор авч алт цуглуулах, creep wave-ийг аюулгүй байрлалд барих үндсэн арга.\nДасгал: 10 минутын demo lobby-д зөвхөн last hit хийж 60+ creep авахыг зориорой.",duration:"12:00",premium:0,hasVideo:false},
 {id:"demo-2",title:"Mid lane: rune control",category:"Mid",level:"Дунд",description:"Power rune, water rune болон lane pressure-ийг ашиглаж map дээр давуу байдал үүсгэх. Rune гарахын өмнө wave-ээ түрж, support-тайгаа мэдээллээ хуваалц.",duration:"18:00",premium:0,hasVideo:false},
 {id:"demo-3",title:"Offlane: space creation",category:"Offlane",level:"Дунд",description:"Дайсны carry-д дарамт үзүүлж farming боломжийг нь багасган, багийнхаа core баатруудад зай гаргах.",duration:"22:00",premium:1,hasVideo:false},
 {id:"demo-4",title:"Map awareness & rotations",category:"Macro",level:"Ахисан",description:"Minimap, teleport, vision болон дайсны харагдахгүй байгаа баатруудын мэдээллээр зөв шийдвэр гаргах.",duration:"25:00",premium:1,hasVideo:false},
 {id:"demo-5",title:"Vision, ward & deward",category:"Hard Support",level:"Анхан",description:"Objective авахын өмнө чухал байрлалд ward тавих, sentry ашиглан дайсны vision-ийг устгах.",duration:"14:00",premium:0,hasVideo:false},
 {id:"demo-6",title:"Smoke & teamfight initiation",category:"Soft Support",level:"Ахисан",description:"Smoke of Deceit ашиглан багтайгаа зохицон эхний цохилтыг зөв баатар руу чиглүүлэх.",duration:"28:00",premium:1,hasVideo:false}
];
type User={id:string,email:string,name:string,role:string,expires:number};
type Lesson={id:string,title:string,category:string,level:string,description:string,duration:string,premium:number,video_key:string|null,video_type:string|null};
const db=()=>{if(!env.DB) throw new Error("Database not available"); return env.DB};
async function getUser():Promise<User|null>{
 const identity=await getChatGPTUser(); if(!identity)return null; const d=db();
 // Dotolia starts owner-private. The first authenticated visitor is the owner.
 // Once an account exists, new accounts can never assign themselves admin.
 await d.prepare("INSERT OR IGNORE INTO users(id,email,name,role,expires,created) VALUES (?, ?, ?, CASE WHEN EXISTS (SELECT 1 FROM users WHERE role = 'admin') THEN 'member' ELSE 'admin' END,0,?)").bind(identity.userId,identity.email,identity.displayName,Date.now()).run();
 return await d.prepare("SELECT id,email,name,role,expires FROM users WHERE id=?").bind(identity.userId).first<User>();
}
const active=(u:User|null)=>!!u&&(u.role==="admin"||u.expires>Date.now());
const allowed=(l:{premium:number},u:User|null)=>!l.premium||active(u);
async function price(){const r=await db().prepare("SELECT value FROM settings WHERE key='price'").first<{value:string}>();return Number(r?.value)||19900}
async function paymentInstruction(){const r=await db().prepare("SELECT value FROM settings WHERE key='payment_instruction'").first<{value:string}>();return r?.value||""}
async function getLesson(id:string){
 const l=await db().prepare("SELECT * FROM lessons WHERE id=?").bind(id).first<Lesson>();return l||seed.find(x=>x.id===id)||null;
}
function stub(l:Lesson){return {id:l.id,title:l.title,category:l.category,level:l.level,description:l.description,duration:l.duration,premium:l.premium,hasVideo:!!l.video_key}}
function clean(s:unknown,max:number){return String(s??"").trim().slice(0,max)}
async function handler(req:Request){
 try{
  const url=new URL(req.url),path=url.pathname.replace(/^\/api\/dotolia\/?/,"").split("/"),action=path[0],id=path[1],method=req.method;
  const d=db(),u=await getUser();
  if(method==="GET"&&action==="state"){
   const rows=(await d.prepare("SELECT * FROM lessons ORDER BY created DESC").all<Lesson>()).results;
   const list=[...rows.map(stub),...seed].map(l=>({...l,description:allowed(l,u)?l.description:"Энэ хичээл Pro гишүүдэд зориулагдсан."}));
   const done=u?(await d.prepare("SELECT lesson_id FROM progress WHERE user_id=?").bind(u.id).all<{lesson_id:string}>()).results.map(x=>x.lesson_id):[];
   const myPayments=u?(await d.prepare("SELECT id,reference,amount,status,created FROM payments WHERE user_id=? ORDER BY created DESC").bind(u.id).all()).results:[];
   return json({user:u,active:active(u),lessons:list,done,price:await price(),paymentInstruction:await paymentInstruction(),myPayments});
  }
  if(method==="GET"&&action==="video"){
   const l=await d.prepare("SELECT * FROM lessons WHERE id=?").bind(id).first<Lesson>();
   if(!l||!l.video_key)return json({error:"Видео байхгүй"},404);
   if(!allowed(l,u))return json({error:"Гишүүнчлэл шаардлагатай"},403);
   if(!env.BUCKET)return json({error:"Видео хадгалах сан идэвхгүй"},503);
   const range=req.headers.get("range");const obj=await env.BUCKET.get(l.video_key,range?{range:req.headers}:undefined);
   if(!obj)return json({error:"Видео олдсонгүй"},404);
   const h=new Headers({"Content-Type":l.video_type||"video/mp4","Accept-Ranges":"bytes","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
   if(range&&obj.range&&"offset" in obj.range&&"length" in obj.range&&typeof obj.range.offset==="number"&&typeof obj.range.length==="number"){h.set("Content-Range",`bytes ${obj.range.offset}-${obj.range.offset+obj.range.length-1}/${obj.size}`);h.set("Content-Length",String(obj.range.length));return new Response(obj.body,{status:206,headers:h})}
   h.set("Content-Length",String(obj.size));return new Response(obj.body,{headers:h});
  }
  if(!u)return json({error:"Нэвтэрнэ үү"},401);
  if(method!=="GET"&&req.headers.get("origin")!==url.origin)return json({error:"Хүсэлт зөвшөөрөгдөөгүй"},403);
  if(method==="POST"&&action==="progress"){
   const l=await getLesson(id);if(!l)return json({error:"Хичээл олдсонгүй"},404);if(!allowed(l,u))return json({error:"Pro гишүүнчлэл шаардлагатай"},403);
   await d.prepare("INSERT OR IGNORE INTO progress(id,user_id,lesson_id,created) VALUES(?,?,?,?)").bind(u.id+":"+id,u.id,id,Date.now()).run();return json({ok:true})
  }
  if(method==="POST"&&action==="profile"){
   const b=await req.json() as {name?:string};const name=clean(b.name,64);if(!name)return json({error:"Нэр оруулна уу"},400);
   await d.prepare("UPDATE users SET name=? WHERE id=?").bind(name,u.id).run();return json({ok:true})
  }
  if(method==="POST"&&action==="subscribe"){
   const b=await req.json() as {reference?:string};const reference=clean(b.reference,160);
   if(!await paymentInstruction())return json({error:"Төлбөрийн мэдээллийг админ хараахан тохируулаагүй байна."},400);
   if(!reference)return json({error:"Гүйлгээний утга эсвэл дугаар оруулна уу"},400);
   const pending=await d.prepare("SELECT id FROM payments WHERE user_id=? AND status='pending'").bind(u.id).first();if(pending)return json({error:"Шалгаж буй хүсэлт байна"},409);
   await d.prepare("INSERT INTO payments(id,user_id,reference,amount,status,created) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),u.id,reference,await price(),"pending",Date.now()).run();return json({ok:true})
  }
  if(u.role!=="admin")return json({error:"Админ эрх шаардлагатай"},403);
  if(method==="GET"&&action==="admin"){
   const [users,lessons,payments]=await Promise.all([d.prepare("SELECT * FROM users ORDER BY created DESC").all(),d.prepare("SELECT * FROM lessons ORDER BY created DESC").all<Lesson>(),d.prepare("SELECT p.*,u.name,u.email FROM payments p JOIN users u ON p.user_id=u.id ORDER BY p.created DESC").all()]);
   return json({users:users.results,lessons:lessons.results.map(stub),payments:payments.results,price:await price(),paymentInstruction:await paymentInstruction()})
  }
  if(method==="POST"&&action==="settings"){
   const b=await req.json() as {price?:number,instruction?:string};const amount=Number(b.price);
   if(!Number.isInteger(amount)||amount<1000||amount>1000000)return json({error:"Үнэ 1,000–1,000,000₮ хооронд байна"},400);
   await d.batch([d.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('price',?)").bind(String(amount)),d.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('payment_instruction',?)").bind(clean(b.instruction,1000))]);return json({ok:true});
  }
  if(method==="POST"&&action==="lesson"){
   const form=await req.formData(),title=clean(form.get("title"),120),category=clean(form.get("category"),40),level=clean(form.get("level"),40),description=clean(form.get("description"),6000),duration=clean(form.get("duration"),20),premium=form.get("premium")==="true"?1:0,file=form.get("file");
   if(!title||!description||!categories.includes(category)||!["Анхан","Дунд","Ахисан"].includes(level))return json({error:"Бүх талбарыг зөв бөглөнө үү"},400);
   const edit=clean(form.get("id"),80),old=edit?await d.prepare("SELECT * FROM lessons WHERE id=?").bind(edit).first<Lesson>():null;
   if(edit&&!old)return json({error:"Хичээл олдсонгүй"},404);const lessonId=old?.id||crypto.randomUUID();
   let key=old?.video_key||null,type=old?.video_type||null,newKey:string|null=null;
   if(file instanceof File&&file.size){
    if(!["video/mp4","video/webm"].includes(file.type)||file.size>45*1024*1024)return json({error:"MP4 эсвэл WebM (45 MB хүртэл) файл сонгоно уу"},400);
    if(!env.BUCKET)return json({error:"Видео хадгалах сан идэвхгүй"},503);
    newKey="videos/"+lessonId+"/"+crypto.randomUUID();await env.BUCKET.put(newKey,file.stream(),{httpMetadata:{contentType:file.type}});key=newKey;type=file.type;
   }
   try{
    await d.prepare("INSERT INTO lessons(id,title,category,level,description,duration,premium,video_key,video_type,created) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,category=excluded.category,level=excluded.level,description=excluded.description,duration=excluded.duration,premium=excluded.premium,video_key=excluded.video_key,video_type=excluded.video_type").bind(lessonId,title,category,level,description,duration||"—",premium,key,type,Date.now()).run();
   }catch(e){if(newKey)await env.BUCKET?.delete(newKey);throw e}
   if(newKey&&old?.video_key)await env.BUCKET?.delete(old.video_key);return json({ok:true,id:lessonId})
  }
  if(method==="DELETE"&&action==="lesson"){
   const old=await d.prepare("SELECT video_key FROM lessons WHERE id=?").bind(id).first<{video_key:string|null}>();
   if(!old)return json({error:"Хичээл олдсонгүй"},404);
   await d.batch([d.prepare("DELETE FROM progress WHERE lesson_id=?").bind(id),d.prepare("DELETE FROM lessons WHERE id=?").bind(id)]);if(old.video_key)await env.BUCKET?.delete(old.video_key);return json({ok:true})
  }
  if(method==="POST"&&action==="payment"){
   const body=await req.json() as {status?:string};if(!["approved","rejected"].includes(body.status||""))return json({error:"Төлөв буруу"},400);
   const p=await d.prepare("SELECT user_id FROM payments WHERE id=? AND status='pending'").bind(id).first<{user_id:string}>();if(!p)return json({error:"Хүсэлт аль хэдийн шийдвэрлэгдсэн"},409);
   if(body.status==="approved"){
    const now=Date.now();
    await d.batch([d.prepare("UPDATE users SET expires=MAX(expires,?)+? WHERE id=? AND EXISTS(SELECT 1 FROM payments WHERE id=? AND status='pending')").bind(now,days,p.user_id,id),d.prepare("UPDATE payments SET status='approved' WHERE id=? AND status='pending'").bind(id)]);
   }else await d.prepare("UPDATE payments SET status='rejected' WHERE id=? AND status='pending'").bind(id).run();
   return json({ok:true})
  }
  return json({error:"Хуудас олдсонгүй"},404);
 }catch(e){console.error("Dotolia",e);return json({error:"Серверийн алдаа гарлаа. Дахин оролдоно уу."},500)}
}
export const GET=handler;export const POST=handler;export const DELETE=handler;
