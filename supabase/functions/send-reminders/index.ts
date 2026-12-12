import { createClient } from "npm:@supabase/supabase-js@2";
import * as webpush from "npm:web-push@4.0.0";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-cron-secret"};
function localParts(date:Date,timezone:string){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date);const p:Record<string,string>={};for(const x of parts)p[x.type]=x.value;return{date:p.year+"-"+p.month+"-"+p.day,time:p.hour+":"+p.minute};}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 const expected=Deno.env.get("CRON_SECRET");if(!expected||req.headers.get("x-cron-secret")!==expected)return new Response("Unauthorized",{status:401,headers:cors});
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),pub=Deno.env.get("VAPID_PUBLIC_KEY"),priv=Deno.env.get("VAPID_PRIVATE_KEY");
 if(!url||!key||!pub||!priv)return new Response("Reminder service secrets are incomplete",{status:500,headers:cors});
 webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")||"mailto:admin@example.com",pub,priv);
 const db=createClient(url,key),now=new Date(),cutoff=new Date(now.getTime()-90*86400000).toISOString();
 const [ir,sr,ur,lr]=await Promise.all([db.from("items").select("*"),db.from("push_subscriptions").select("*"),db.from("user_settings").select("*"),db.from("usage_logs").select("item_id,quantity_used,logged_at").gte("logged_at",cutoff).order("logged_at")]);
 for(const r of [ir,sr,ur,lr])if(r.error)return new Response(r.error.message,{status:500,headers:cors});
 const settings=new Map((ur.data||[]).map((s:any)=>[s.user_id,s])),usage=new Map<string,any[]>();
 for(const x of lr.data||[])usage.set(x.item_id,[...(usage.get(x.item_id)||[]),x]);
 const batches=new Map<string,{date:string,low:any[],expiring:any[]}>();let autoAdded=0,disabled=0,notScheduled=0,skipped=0,sent=0,removed=0;
 for(const item of ir.data||[]){
  if(item.is_active===false)continue;
  const s:any=settings.get(item.user_id)||{timezone:"America/Chicago",reminder_enabled:true,reminder_time:"09:00",reorder_buffer_days:14};
  let local;try{local=localParts(now,s.timezone||"America/Chicago")}catch{local=localParts(now,"America/Chicago")}
  const logs=usage.get(item.id)||[];let dpu=Number(item.days_per_unit)||1;
  if(logs.length>=3){const span=(new Date(logs.at(-1).logged_at).getTime()-new Date(logs[0].logged_at).getTime())/86400000;if(span>=14){const used=logs.reduce((n:number,x:any)=>n+Number(x.quantity_used||0),0);if(used>0)dpu=span/used}}
  const remaining=Math.max(0,Number(item.quantity||0)*dpu),lead=Math.max(0,Number(item.lead_days||0)),buffer=Math.max(0,Number(s.reorder_buffer_days??14));
  const low=remaining<=lead+buffer||item.shopping===true;
  if(low&&item.shopping!==true){const x=await db.from("items").update({shopping:true}).eq("id",item.id).eq("user_id",item.user_id);if(!x.error)autoAdded++}
  const expired=item.expires_on&&item.expires_on<=new Date(now.getTime()+30*86400000).toISOString().slice(0,10);
  if(s.reminder_enabled===false){disabled++;continue}
  const minute=Number(local.time.slice(0,2))*60+Number(local.time.slice(3,5)),target=String(s.reminder_time||"09:00").slice(0,5),targetMinute=Number(target.slice(0,2))*60+Number(target.slice(3,5)),delta=minute-targetMinute;
  if(delta<0||delta>15){notScheduled++;continue}
  if(low||expired){const b=batches.get(item.user_id)||{date:local.date,low:[],expiring:[]};if(low)b.low.push(item);if(expired)b.expiring.push(item);batches.set(item.user_id,b)}
 }
 for(const [uid,b] of batches){
  const prior=await db.from("reminder_runs").select("user_id").eq("user_id",uid).eq("reminder_date",b.date).maybeSingle();if(prior.error||prior.data){skipped++;continue}
  const subs=(sr.data||[]).filter((x:any)=>x.user_id===uid);if(!subs.length){skipped++;continue}
  const low=b.low.slice(0,5).map((x:any)=>x.name),exp=b.expiring.slice(0,5).map((x:any)=>x.name+(x.expires_on<now.toISOString().slice(0,10)?" (expired)":"")),parts=[];
  if(low.length)parts.push("Low stock: "+low.join(", ")+(b.low.length>5?" +"+(b.low.length-5)+" more":""));
  if(exp.length)parts.push("Expiring: "+exp.join(", ")+(b.expiring.length>5?" +"+(b.expiring.length-5)+" more":""));
  let success=false;
  for(const sub of subs){try{await webpush.sendNotification(sub.subscription,JSON.stringify({title:"Home Supply: "+(b.low.length+b.expiring.length)+" item alerts",body:parts.join(" · "),url:"/Home-Supply/"}));success=true;sent++}catch(e){const status=(e as any)?.statusCode;if(status===404||status===410){await db.from("push_subscriptions").delete().eq("id",sub.id);removed++}else console.error("Push delivery failed",e)}}
  if(success){const saved=await db.from("reminder_runs").upsert({user_id:uid,reminder_date:b.date},{onConflict:"user_id,reminder_date"});if(saved.error)console.error("Reminder history write failed",saved.error)}
 }
 return new Response(JSON.stringify({date:now.toISOString(),usersWithAlerts:batches.size,notificationsSent:sent,autoAddedToShopping:autoAdded,skipped,disabled,notScheduled,expiredSubscriptionsRemoved:removed}),{headers:{...cors,"Content-Type":"application/json"}});
});