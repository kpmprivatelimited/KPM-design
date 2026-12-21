import {
  checkDriveAccess,
  uploadDriveFile,
  downloadDriveFile,
  deleteDriveFile,
  MAX_ATTACHMENT_SIZE
} from "./google-drive.js";

const id = () => crypto.randomUUID();
const json = (data,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store","Vary":"Origin"}});
const fail = (status,error) => json({error},status);
const denied = () => fail(403,"Access denied");
const welcome = "Welcome to KPM Private Limited. How can we assist you today?";

async function handle(req,env) {
  const path = new URL(req.url).pathname;
  const method = req.method;
  const pageOffset=Number(new URL(req.url).searchParams.get("offset")||0);
  if(!Number.isSafeInteger(pageOffset)||pageOffset<0)return fail(400,"Invalid offset");
  if(path==="/health") return json({service:"kpm-support",revision:19,mode:env.SUPPORT_ENV||"test"});
  const origin = env.ACCOUNTS ? "https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev" : env.KPM_AUTH_API_ORIGIN;
  if(env.SUPPORT_ENV==="production"&&!env.ACCOUNTS)return fail(503,"Account service unavailable");
  if(!env.DB || !origin || new URL(origin).origin!==origin || !origin.startsWith("https://") ||
     (!env.ACCOUNTS && origin.includes("preview") && env.SUPPORT_ENV!=="staging")) return fail(503,"Support unavailable");
  const authorization = req.headers.get("Authorization")||"";
  if(!/^Bearer [a-f0-9]{64}$/.test(authorization)) return fail(401,"Sign in required");
  let user;
  try{
    const url=origin+"/api/auth/account/me";
    const options={headers:{authorization,accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(8000)};
    const auth=env.ACCOUNTS
      ? await env.ACCOUNTS.fetch(new Request(url,options))
      : await fetch(url,options);
    if(!auth.ok)return fail([401,403].includes(auth.status)?401:503,"Session unavailable");
    user=(await auth.json()).user;
  }catch{
    return fail(503,"Unable to verify your session. Please retry.");
  }
  if(!user?.id || !["customer","partner","admin","super_admin"].includes(user.role)) return denied();
  const uid = String(user.id);
  // The portal exposes Super Admin as either an admin with superAdmin=true
  // or the explicit super_admin role. Normalize both before inbox scoping.
  const admin = user.role==="admin" || user.role==="super_admin";
  const root = admin && (user.role==="super_admin" || user.superAdmin===true);
  const role = root?"super_admin":user.role;
  const db = env.DB;
  const sql = (s,...args) => args.length?db.prepare(s).bind(...args):db.prepare(s);
  await sql("INSERT INTO support_users(id,portal_role,display_name) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET portal_role=excluded.portal_role,display_name=excluded.display_name",uid,role,String(user.name||user.username||role).slice(0,100)).run();
  if(path==="/api/support/drive-status" && method==="GET"){
    if(!root)return denied();
    await checkDriveAccess(env,true);
    return json(await sql("SELECT status,checked_at FROM support_provider_health WHERE provider='drive'").first());
  }
  const access = path==="/api/support/access";
  if(access && !root) return denied();
  if(admin && !root){
    if(user.access){
      const chat=user.access.chat;
      // Only full agents are eligible for new call routing or assignment.
      await sql("INSERT INTO support_access VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled WHERE enabled<>excluded.enabled",uid,Number(chat==="full")).run();
      if(chat!=="full" && (chat!=="view" || method!=="GET" || path.startsWith("/api/support/calls") || path==="/api/support/incoming"))return denied();
    }else if(!await sql("SELECT 1 FROM support_access WHERE user_id=? AND enabled=1",uid).first())return denied();
  }
  let b={};
  if(["POST","PATCH"].includes(method)&&!path.endsWith("/files") && !path.endsWith("/attachments")){
    if(!req.headers.get("content-type")?.startsWith("application/json")) return fail(415,"JSON required");
    const raw=await req.text();
    if(raw.length>32000) return fail(413,"Payload too large");
    try{b=JSON.parse(raw)}catch{return fail(400,"Invalid JSON")}
    if(!b || typeof b!=="object" || Array.isArray(b)) return fail(400,"Invalid request");
  }
  const audit=(action,type,target,details)=>sql("INSERT INTO support_audit_log(id,actor_id,action,resource_type,resource_id,details_json) VALUES(?,?,?,?,?,?)",id(),uid,action,type,target,JSON.stringify(details));
  if(access && method==="GET") return json({users:(await sql("SELECT u.id,u.display_name,COALESCE(a.enabled,0) enabled FROM support_users u LEFT JOIN support_access a ON u.id=a.user_id WHERE u.portal_role='admin' ORDER BY u.display_name").all()).results});
  if(access && method==="PATCH"){
    if(typeof b.enabled!=="boolean" || typeof b.userId!=="string" || !await sql("SELECT 1 FROM support_users WHERE id=? AND portal_role='admin'",b.userId).first()) return fail(400,"Invalid administrator");
    await db.batch([sql("INSERT INTO support_access VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled",b.userId,Number(b.enabled)),audit("support.access","admin",b.userId,{enabled:b.enabled})]);
    return json({enabled:b.enabled});
  }

  // KPM Care: Partner recording permissions.
  if(path==="/api/support/recording-permission" && method==="GET"){
    const permission=user.role==="partner"
      ? await sql("SELECT enabled FROM support_recording_access WHERE user_id=?",uid).first()
      : null;

    return json({
      enabled:admin || permission?.enabled===1,
      canManage:root
    });
  }

  if(path==="/api/support/recording-access"){
    if(!root)return denied();

    if(method==="GET"){
      const rows=await sql(
        "SELECT u.id,u.display_name,COALESCE(a.enabled,0) enabled FROM support_users u LEFT JOIN support_recording_access a ON u.id=a.user_id WHERE u.portal_role='partner' ORDER BY u.display_name"
      ).all();

      return json({users:rows.results});
    }

    if(method==="PATCH"){
      if(typeof b.enabled!=="boolean" ||
         typeof b.userId!=="string" ||
         !await sql("SELECT 1 FROM support_users WHERE id=? AND portal_role='partner'",b.userId).first()){
        return fail(400,"Invalid partner");
      }

      await db.batch([
        sql(
          "INSERT INTO support_recording_access(user_id,enabled,updated_by) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP",
          b.userId,Number(b.enabled),uid
        ),
        sql(
          "UPDATE support_calls SET recording_status='stopped' WHERE ?=0 AND recording_status IN ('notifying','recording') AND id IN (SELECT call_id FROM support_recording_owners WHERE user_id=?)",
          Number(b.enabled),b.userId
        ),
        audit("recording.access","partner",b.userId,{enabled:b.enabled})
      ]);

      return json({enabled:b.enabled});
    }

    return fail(405,"Method unavailable");
  }

  const base="/api/support/conversations";
  if(path===base && method==="POST"){
    if(admin) return denied();
    const cid=id();
    await db.batch([
      sql("INSERT INTO support_conversations(id,created_by,portal_role,subject) VALUES(?,?,?,?)",cid,uid,role,String(b.subject||"Live support request").slice(0,160)),
      sql("INSERT INTO support_tickets(id,conversation_id,created_by,subject) VALUES(?,?,?,?)",id(),cid,uid,String(b.subject||"Live support request").slice(0,160)),
      sql("INSERT INTO support_participants VALUES(?,?,?,CURRENT_TIMESTAMP)",cid,uid,role),
      sql("INSERT INTO support_messages(id,conversation_id,sender_id,body,message_type) VALUES(?,?,?,?,'system')",id(),cid,uid,env.WELCOME_MESSAGE||welcome)
    ]);
    return json({id:cid},201);
  }
  const scope=root?"1":admin?"(c.assigned_to IS NULL OR c.assigned_to=?1)":"(c.created_by=?1 AND c.portal_role=?2)";
  const args=root?[]:admin?[uid]:[uid,role];
  // Use the inbox scope for all customer history, including closed threads.
  if(path==="/api/support/customer-history"&&method==="GET"){
    if(!admin)return denied();
    const customer=new URL(req.url).searchParams.get("customer");
    if(!customer||customer.length>128)return fail(400,"Missing customer");
    const result=await sql(`SELECT c.id,c.subject,c.status,c.created_at,t.id ticket,t.status ticketStatus,
      t.created_at opened,t.updated_at updated,agent.display_name assigned,c.assigned_to
      FROM support_conversations c LEFT JOIN support_tickets t ON t.conversation_id=c.id
      LEFT JOIN support_users agent ON agent.id=c.assigned_to
      WHERE ${scope} AND c.portal_role='customer' AND c.created_by=?
      ORDER BY c.created_at DESC,c.id LIMIT 100 OFFSET ?`,...args,customer,pageOffset).all();
    return json({rows:result.results});
  }
  if(path===base && method==="GET"){
    const result=await sql(`SELECT c.id,c.created_by,c.portal_role,c.subject,
      CASE WHEN c.status='pending' THEN 'in_progress' ELSE c.status END AS status,
      c.assigned_to,c.last_message_at,c.created_at,c.updated_at,
      u.display_name AS customer_name,
      (SELECT id FROM support_tickets WHERE conversation_id=c.id) ticket_id,
      (SELECT status FROM support_tickets WHERE conversation_id=c.id) ticket_status,
      (SELECT COUNT(*) FROM support_messages m WHERE m.conversation_id=c.id AND m.sender_id<>?
       AND m.rowid>COALESCE((SELECT last_seq FROM support_reads WHERE user_id=? AND conversation_id=c.id),0)) unread
      FROM support_conversations c JOIN support_users u ON u.id=c.created_by
      WHERE ${scope.replace(/\?\d/g,"?")} ORDER BY c.last_message_at DESC,c.rowid DESC LIMIT 100 OFFSET ?`,uid,uid,...args,pageOffset).all();
    const agents=admin?(await sql("SELECT u.id,u.display_name FROM support_users u LEFT JOIN support_access a ON u.id=a.user_id WHERE u.portal_role='super_admin' OR (u.portal_role='admin' AND a.enabled=1) ORDER BY u.display_name").all()).results:undefined;
    return json({conversations:result.results,agents});
  }
  // Route only between the requester and the currently assigned support user.
  if(path==="/api/support/incoming" && method==="GET"){
    const party=admin?"c.assigned_to=? AND c.created_by=k.caller_id":"c.created_by=? AND c.assigned_to=k.caller_id AND c.portal_role=?";
    const incoming=await sql("SELECT k.id,k.conversation_id,k.caller_id,k.callee_id,k.status FROM support_calls k JOIN support_conversations c ON c.id=k.conversation_id WHERE k.callee_id=? AND k.status='ringing' AND k.started_at>datetime('now','-1 minute') AND "+party+" ORDER BY k.rowid DESC LIMIT 1",uid,uid,...(admin?[]:[role])).first();
    return json({call:incoming||null});
  }
  const callPath=path.match(/^\/api\/support\/calls\/([\w-]+)\/(signal|recording|recording-consent|status|ice-servers)$/);
  if(path==="/api/support/calls" || callPath){
    const call=callPath?await sql("SELECT * FROM support_calls WHERE id=?",callPath[1]).first():null;
    const cid=callPath?call?.conversation_id:method==="GET"?new URL(req.url).searchParams.get("conversationId"):b.conversationId;
    if(typeof cid!=="string")return denied();
    const c=await sql("SELECT c.* FROM support_conversations c WHERE "+scope+" AND c.id=?",...args,cid).first();
    if(!c || (admin && c.assigned_to!==uid))return denied();
    const peer=admin?c.created_by:c.assigned_to;
    if(!peer)return fail(409,"Assign an agent before calling");
    if(!admin&&!await sql("SELECT 1 FROM support_users u LEFT JOIN support_access a ON a.user_id=u.id WHERE u.id=? AND (u.portal_role='super_admin' OR (u.portal_role='admin' AND a.enabled=1))",peer).first())return fail(409,"Agent unavailable");
    await sql("UPDATE support_calls SET status=CASE WHEN status='ringing' THEN 'missed' ELSE 'ended' END,ended_at=CURRENT_TIMESTAMP WHERE conversation_id=? AND ((status='ringing' AND started_at<datetime('now','-1 minute')) OR (status='accepted' AND started_at<datetime('now','-2 hours')))",cid).run();
    await sql("DELETE FROM support_call_events WHERE (event_type NOT IN ('turn','hold','resume') AND created_at<datetime('now','-5 minutes')) OR created_at<datetime('now','-3 hours')").run();
    if(callPath && !await sql("SELECT 1 FROM support_calls WHERE id=? AND status IN ('ringing','accepted')",call.id).first())return fail(409,"Call ended");
    if(!callPath){
      if(method==="GET")return json({call:await sql("SELECT id,status,caller_id,callee_id,call_type FROM support_calls WHERE conversation_id=? AND status IN ('ringing','accepted') AND ((caller_id=? AND callee_id=?) OR (callee_id=? AND caller_id=?)) ORDER BY rowid DESC LIMIT 1",cid,uid,peer,uid,peer).first()||null});
      if(method!=="POST" || (b.calleeId && b.calleeId!==peer))return denied();
      const key=id(),type=b.type==="video"?"video":"voice";
      const result=await sql("INSERT INTO support_calls(id,conversation_id,caller_id,callee_id,call_type) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM support_calls WHERE conversation_id=? AND status IN ('ringing','accepted'))",key,cid,uid,peer,type,cid).run();
      if(!result.meta.changes)return fail(409,"Call already open");
      return json({id:key,status:"ringing",type,signallingPath:"/api/support/calls/"+key+"/signal"},201);
    }
    const caller=call.caller_id===uid;
    if(!(caller && call.callee_id===peer || call.callee_id===uid && call.caller_id===peer))return denied();
    if(!["ringing","accepted"].includes(call.status))return fail(409,"Call ended");
    if(callPath[2]==="ice-servers" && method==="POST"){
      if(!env.TURN_CONFIG)return fail(503,"Relay unavailable");
      const {id:key,token}=JSON.parse(env.TURN_CONFIG);
      if(!key||!token)return fail(503,"Relay unavailable");
      // Reserve one issuance per participant. Never persist the ICE credentials.
      const reservation=id();
      const issued=await sql("INSERT INTO support_call_events(id,call_id,actor_id,event_type) SELECT ?,?,?,'turn' WHERE NOT EXISTS (SELECT 1 FROM support_call_events WHERE call_id=? AND actor_id=? AND event_type='turn')",reservation,call.id,uid,call.id,uid).run();
      if(!issued.meta.changes)return fail(429,"Relay already requested");
      try{
        const response=await fetch("https://rtc.live.cloudflare.com/v1/turn/keys/"+encodeURIComponent(key)+"/credentials/generate-ice-servers",{
          method:"POST",redirect:"manual",signal:AbortSignal.timeout(5000),
          headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
          body:JSON.stringify({ttl:7500})
        });
        if(!response.ok)throw Error();
        const {iceServers}=await response.json();
        const servers=[];
        for(const entry of iceServers){
          const urls=[entry.urls].flat().filter(url=>/^turns?:turn[.]cloudflare[.]com:(3478|5349|443|80)[?]transport=(udp|tcp)$/.test(url));
          if(urls.length&&entry.username&&entry.credential)servers.push({urls,username:entry.username,credential:entry.credential});
        }
        if(!servers.length)throw Error();
        return json({iceServers:servers});
      }catch{
        await sql("DELETE FROM support_call_events WHERE id=?",reservation).run();
        return fail(503,"Relay unavailable");
      }
    }
    if(callPath[2]==="status" && method==="POST"){
      const status=b.status;
      if(!["accepted","declined","ended","failed"].includes(status) || (["accepted","declined"].includes(status) && (caller || call.status!=="ringing")))return denied();
      const result=await sql("UPDATE support_calls SET status=?,ended_at=CASE WHEN ?='accepted' THEN NULL ELSE CURRENT_TIMESTAMP END WHERE id=? AND status=?",status,status,call.id,call.status).run();
      if(!result.meta.changes)return fail(409,"Call changed");
      if(status!=="accepted")await sql("DELETE FROM support_call_events WHERE call_id=?",call.id).run();
      return json({status});
    }

    const recordingPermission = admin || (
      user.role==="partner" &&
      !!await sql(
        "SELECT 1 FROM support_recording_access WHERE user_id=? AND enabled=1",
        uid
      ).first()
    );

    const recordingOwner = await sql(
      "SELECT user_id FROM support_recording_owners WHERE call_id=?",
      call.id
    ).first();

    if(callPath[2]==="recording" && method==="POST"){
      if(call.status!=="accepted")
        return fail(409,"Active call required");

      if(b.action==="start"){
        if(!recordingPermission || recordingOwner)
          return denied();

        // Authorized staff starts recording directly. The customer client
        // receives the recording notice and acknowledges delivery automatically;
        // no customer approval action is required.
        const results=await db.batch([
          sql(
            "INSERT INTO support_recording_owners(call_id,user_id) SELECT id,? FROM support_calls WHERE id=? AND status='accepted' AND recording_status IN ('not_requested','consent_pending','consented') AND (?=1 OR EXISTS(SELECT 1 FROM support_recording_access WHERE user_id=? AND enabled=1)) ON CONFLICT(call_id) DO NOTHING",
            uid,call.id,Number(admin),uid
          ),
          sql(
            "UPDATE support_calls SET recording_status='notifying' WHERE id=? AND status='accepted' AND recording_status IN ('not_requested','consent_pending','consented') AND EXISTS(SELECT 1 FROM support_recording_owners WHERE call_id=? AND user_id=?)",
            call.id,call.id,uid
          )
        ]);

        if(!results[0].meta.changes ||
           !results[1].meta.changes)
          return fail(409,"Recording changed");

        await audit("call.recording_started","call",call.id,{notice:"customer_notice_sent_by_client",recordingOwner:uid}).run();
        return json({recordingStatus:"notifying"});
      }

      const owner=recordingOwner?.user_id;

      const next=
        b.action==="notified" &&
        owner===peer &&
        call.recording_status==="notifying"
          ?"recording":
        b.action==="stop" &&
        owner===uid &&
        ["notifying","recording"].includes(
          call.recording_status
        )
          ?"stopped":null;

      if(!next)return denied();

      const update=await sql(
        "UPDATE support_calls SET recording_status=? WHERE id=? AND status='accepted' AND recording_status=?",
        next,call.id,call.recording_status
      ).run();

      if(!update.meta.changes)
        return fail(409,"Recording changed");

      return json({recordingStatus:next});
    }

    if(callPath[2]==="recording-consent" && method==="POST"){
      if(call.status!=="accepted" || typeof b.consent!=="boolean")return fail(409,"Active call required");
      if(["notifying","recording","stopped"].includes(call.recording_status))return denied();
      if(!recordingPermission && b.consent && call.recording_status!=="consent_pending")return denied();
      const field=caller?"recording_consent_caller":"recording_consent_callee";
      const other=caller?"recording_consent_callee":"recording_consent_caller";
      const consent=b.consent===true?1:0;
      await sql("UPDATE support_calls SET "+field+"=?,recording_status=CASE WHEN ?=0 THEN 'rejected' WHEN "+other+"=1 THEN 'consented' ELSE 'consent_pending' END WHERE id=? AND status='accepted' AND recording_status IN ('not_requested','consent_pending','consented')",consent,consent,call.id).run();
      const row=await sql("SELECT recording_status FROM support_calls WHERE id=?",call.id).first();
      return json({recordingStatus:row.recording_status,recordingAvailable:recordingPermission&&row.recording_status==="consented"});
    }
    if(callPath[2]==="signal"){
      if(method==="GET"){
        const cursor=Number(new URL(req.url).searchParams.get("after")||0);
        if(!Number.isSafeInteger(cursor)||cursor<0)return fail(400,"Invalid cursor");
        const events=await sql("SELECT rowid seq,event_type,details_json FROM support_call_events WHERE call_id=? AND ((actor_id=? AND event_type IN ('offer','answer','ice')) OR event_type IN ('hold','resume')) AND rowid>? AND created_at>datetime('now','-5 minutes') ORDER BY rowid LIMIT 100",call.id,peer,cursor).all();
        const hold=await sql("SELECT event_type FROM support_call_events WHERE call_id=? AND event_type IN ('hold','resume') ORDER BY rowid DESC LIMIT 1",call.id).first();
        return json({
          events:events.results,
          status:call.status,
          recording:call.recording_status,
          recordingOwner:recordingOwner?.user_id||null,
          recordingPermission,
          holdStatus:hold?.event_type||null
        });
      }
      if(method!=="POST" || !["offer","answer","ice","hold","resume"].includes(b.type) ||
         b.type==="offer"&&!caller || b.type==="answer"&&(caller||call.status!=="accepted") ||
         ["hold","resume"].includes(b.type)&&(!admin||call.status!=="accepted") || !b.data)return denied();
      await sql("INSERT INTO support_call_events(id,call_id,actor_id,event_type,details_json) VALUES(?,?,?,?,?)",id(),call.id,uid,b.type,JSON.stringify(b.data)).run();
      return json({ok:true},201);
    }
    return fail(405,"Method unavailable");
  }
  const match=path.match(/^\/api\/support\/conversations\/([\w-]+)\/(activity|messages|assign|ticket|read|history|files|lifecycle|attachments|status|close|reopen)$/);
  if(!match) return fail(404,"Not found");
  const [,cid,action]=match;
  const conv=await sql("SELECT c.* FROM support_conversations c WHERE "+scope+" AND c.id=?",...args,cid).first();
  if(!conv) return denied();
  if(action==="lifecycle"&&method==="PATCH"&&admin){
    if(!["open","closed"].includes(b.status))return fail(400,"Invalid status");
    await db.batch([sql("UPDATE support_conversations SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",b.status,cid),
      sql("UPDATE support_tickets SET status=?,updated_at=CURRENT_TIMESTAMP WHERE conversation_id=?",b.status,cid),
      audit("conversation."+b.status,"conversation",cid,{})]);
    return json({ok:true});
  }
  if(action==="files"){
    const params=new URL(req.url).searchParams;
    if(method==="GET"){
      const file=await sql("SELECT id,name,mime,parts,bytes,call_id FROM support_files WHERE id=? AND conversation_id=?",params.get("id"),cid).first();
      if(!file)return denied();

      if(file.call_id&&!admin){
        if(user.role!=="partner" ||
           !await sql(
             "SELECT 1 FROM support_recording_owners o JOIN support_recording_access a ON a.user_id=o.user_id WHERE o.call_id=? AND o.user_id=? AND a.enabled=1",
             file.call_id,uid
           ).first())
          return denied();
      }
      const index=Number(params.get("part"));
      if(!Number.isInteger(index)||index<0||index>=file.parts)return fail(400,"Invalid part");
      const row=await sql("SELECT data FROM support_file_parts WHERE file_id=? AND part=?",file.id,index).first();
      return json({...file,data:row.data});
    }
    if(method!=="POST")return denied();
    const callId=params.get("call")||null;
    if(callId){
      const allowed=await sql(
        "SELECT 1 FROM support_calls k JOIN support_recording_owners o ON o.call_id=k.id WHERE k.id=? AND k.conversation_id=? AND o.user_id=? AND (k.caller_id=? OR k.callee_id=?) AND k.recording_status IN ('recording','stopped')",
        callId,cid,uid,uid,uid
      ).first();

      const permitted=admin || (
        user.role==="partner" &&
        !!await sql(
          "SELECT 1 FROM support_recording_access WHERE user_id=? AND enabled=1",
          uid
        ).first()
      );

      if(!allowed||!permitted)return denied();
    }
    const mime=req.headers.get("content-type")?.split(";")[0];
    const kinds=callId?{"audio/webm":"webm","audio/mp4":"m4a","audio/ogg":"ogg"}:{"image/png":"png","image/jpeg":"jpg","image/webp":"webp","application/pdf":"pdf","text/plain":"txt"};
    if(!Object.hasOwn(kinds,mime))return fail(415,"Unsupported file type");
    const limit=(callId?32:5)*1024*1024;
    const size=Number(req.headers.get("content-length"));
    if(!size||size>limit)return fail(413,"File too large or empty");
    const bytes=new Uint8Array(await req.arrayBuffer());
    if(bytes.length!==size)return fail(400,"File size mismatch");
    const prefix=String.fromCharCode(...bytes.subarray(0,12));
    const valid={"image/png":prefix.startsWith("\x89PNG\r\n\x1a\n"),"image/jpeg":prefix.startsWith("\xff\xd8\xff"),"image/webp":prefix.startsWith("RIFF")&&prefix.slice(8)==="WEBP","application/pdf":prefix.startsWith("%PDF-"),"text/plain":!bytes.includes(0),"audio/webm":prefix.startsWith("\x1a\x45\xdf\xa3"),"audio/mp4":prefix.slice(4,8)==="ftyp","audio/ogg":prefix.startsWith("OggS")};
    if(!valid[mime])return fail(415,"File contents do not match the type");
    const key=id(),name=(callId?"KPM-"+callId:(params.get("name")||"file").replace(/\.[^.]*$/,"").replace(/[^a-zA-Z0-9 _-]/g,"_").slice(0,80))+"."+kinds[mime];
    const step=786432,parts=Math.ceil(size/step);
    const batch=[sql("INSERT INTO support_files(id,conversation_id,actor_id,call_id,name,mime,bytes,parts) VALUES(?,?,?,?,?,?,?,?)",key,cid,uid,callId,name,mime,size,parts)];
    for(let i=0;i<parts;i++){
      let data="";
      for(let j=i*step;j<Math.min(size,(i+1)*step);j+=12288)data+=btoa(String.fromCharCode(...bytes.subarray(j,j+12288)));
      batch.push(sql("INSERT INTO support_file_parts VALUES(?,?,?)",key,i,data));
    }
    if(!callId)batch.push(sql("INSERT INTO support_messages(id,conversation_id,sender_id,body,message_type,attachment_key,attachment_name,attachment_type,attachment_size) VALUES(?,?,?,?,'attachment',?,?,?,?)",id(),cid,uid,name,key,name,mime,size),
      sql("UPDATE support_conversations SET last_message_at=CURRENT_TIMESTAMP,status='open' WHERE id=?",cid),
      sql("UPDATE support_tickets SET status='open' WHERE conversation_id=? AND status='closed'",cid));
    await db.batch(batch);
    return json({id:key},201);
  }
  if(action==="activity"&&method==="GET"){
    if(!admin)return denied();
    const result=await sql(`SELECT * FROM (
      SELECT l.created_at time,l.action kind,coalesce(u.display_name,l.actor_id) actor,
       coalesce(target.display_name,json_extract(l.details_json,'$.to'),json_extract(l.details_json,'$.status')) detail,
       l.id id,NULL attachment FROM support_audit_log l LEFT JOIN support_users u ON u.id=l.actor_id
       LEFT JOIN support_users target ON target.id=json_extract(l.details_json,'$.to')
       WHERE l.resource_type='conversation' AND l.resource_id=?
      UNION ALL SELECT m.created_at,m.message_type,CASE WHEN m.message_type='system' THEN 'KPM Care' ELSE u.display_name END,
       m.body,m.id,m.attachment_name FROM support_messages m JOIN support_users u ON m.sender_id=u.id WHERE m.conversation_id=?
      UNION ALL SELECT k.started_at,'call.'||k.status,u.display_name,
       CASE WHEN k.caller_id=? THEN 'Incoming' ELSE 'Outgoing' END||coalesce(' · ended '||k.ended_at,''),k.id,NULL
       FROM support_calls k LEFT JOIN support_users u ON u.id=CASE WHEN k.caller_id=? THEN k.callee_id ELSE k.caller_id END WHERE k.conversation_id=?
     ) ORDER BY time DESC,id LIMIT 100 OFFSET ?`,cid,cid,conv.created_by,conv.created_by,cid,pageOffset).all();
    return json({rows:result.results});
  }
  if(action==="history" && method==="GET"){
    await sql("UPDATE support_calls SET status=CASE WHEN status='ringing' THEN 'missed' ELSE 'ended' END,ended_at=CURRENT_TIMESTAMP WHERE conversation_id=? AND ((status='ringing' AND started_at<=datetime('now','-1 minute')) OR (status='accepted' AND started_at<datetime('now','-2 hours')))",cid).run();
    const rows=await sql("SELECT k.id,k.caller_id=? outgoing,k.caller_id=c.created_by customer_started,k.status,k.started_at,k.ended_at,CASE WHEN ?=1 OR EXISTS(SELECT 1 FROM support_recording_owners o JOIN support_recording_access a ON a.user_id=o.user_id WHERE o.call_id=k.id AND o.user_id=? AND a.enabled=1) THEN f.id END recording_id FROM support_calls k JOIN support_conversations c ON c.id=k.conversation_id LEFT JOIN support_files f ON f.call_id=k.id WHERE k.conversation_id=? ORDER BY k.rowid DESC LIMIT 100 OFFSET ?",uid,Number(admin),uid,cid,pageOffset).all();
    return json({calls:rows.results});
  }
  if(action==="attachments" && method==="POST"){
    if(!req.headers.get("content-type")?.startsWith("multipart/form-data;"))
      return fail(415,"File upload required");

    // Browsers and HTTP/2 proxies are not required to expose Content-Length
    // for multipart uploads. Validate the actual File size after parsing instead.
    const lengthHeader=req.headers.get("content-length");
    if(lengthHeader && Number(lengthHeader)>MAX_ATTACHMENT_SIZE+65536)
      return fail(413,"Maximum file size is 10 MB");

    const form=await req.formData();
    const file=form.get("file");

    if(!(file instanceof File) || !file.size ||
       file.size>MAX_ATTACHMENT_SIZE)
      return fail(400,"Select a file up to 10 MB");

    const name=file.name.replace(/[\\/\x00-\x1f\x7f]/g,"_").slice(0,180);
    if(!/\.(pdf|png|jpe?g|webp|txt|csv|docx|xlsx)$/i.test(name))
      return fail(415,"File type not supported");

    const mid=id();
    let stored;
    try{
      stored=await uploadDriveFile(env,
        new File([file],name,{type:"application/octet-stream"}));
    }catch{
      return fail(502,"Attachment storage unavailable. Please contact KPM Support.");
    }

    try{
      await db.batch([
        sql("INSERT OR IGNORE INTO support_tickets(id,conversation_id,created_by,assigned_to,subject) VALUES(?,?,?,?,?)",
          id(),cid,conv.created_by,conv.assigned_to,conv.subject),
        sql("INSERT INTO support_messages(id,conversation_id,sender_id,body,message_type,attachment_key,attachment_name,attachment_type,attachment_size) VALUES(?,?,?,?,'attachment',?,?,?,?)",
          mid,cid,uid,name,"drive:"+stored.id,name,"application/octet-stream",file.size),
        sql("UPDATE support_tickets SET status='open' WHERE conversation_id=? AND status='closed'",cid),
        sql("UPDATE support_conversations SET last_message_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,status='open' WHERE id=?",cid)
      ]);
    }catch(e){
      await deleteDriveFile(env,stored.id).catch(()=>{});
      console.error("KPM attachment database save failed",String(e?.message||e));
      return fail(503,"Attachment database save failed");
    }
    return json({id:mid},201);
  }

  if(action==="attachments" && method==="GET"){
    const mid=new URL(req.url).searchParams.get("messageId");
    const item=await sql(
      "SELECT attachment_key,attachment_name FROM support_messages WHERE conversation_id=? AND id=? AND message_type='attachment'",
      cid,mid
    ).first();

    if(!item?.attachment_key)return fail(404,"Attachment not found");

    if(!item.attachment_key.startsWith("drive:")){
      const legacy=await sql(
        "SELECT id,bytes,parts FROM support_files WHERE id=? AND conversation_id=? AND call_id IS NULL",
        item.attachment_key,cid
      ).first();

      if(!legacy)return fail(404,"Attachment not found");

      if(legacy.bytes>MAX_ATTACHMENT_SIZE)
        return fail(413,"File too large");

      const rows=await sql(
        "SELECT part,data FROM support_file_parts WHERE file_id=? ORDER BY part",
        legacy.id
      ).all();

      if(rows.results.length!==legacy.parts)
        return fail(503,"Attachment incomplete");

      const chunks=rows.results.map(row=>
        Uint8Array.from(atob(row.data),c=>c.charCodeAt(0))
      );

      const blob=new Blob(chunks);
      if(blob.size!==legacy.bytes)
        return fail(503,"Attachment size mismatch");

      return new Response(blob,{
        headers:{
          "Content-Type":"application/octet-stream",
          "Content-Disposition":"attachment",
          "Cache-Control":"private, no-store",
          "X-Content-Type-Options":"nosniff"
        }
      });
    }
    const file=await downloadDriveFile(env,item.attachment_key.slice(6));
    return new Response(file.body,{
      headers:{
        "Content-Type":"application/octet-stream",
        "Content-Disposition":"attachment",
        "Cache-Control":"private, no-store",
        "X-Content-Type-Options":"nosniff"
      }
    });
  }

  if(action==="messages" && method==="GET"){
    const result=await sql("SELECT * FROM (SELECT rowid seq,id,sender_id,body,message_type,CASE WHEN attachment_key LIKE 'drive:%' THEN NULL ELSE attachment_key END attachment_key,attachment_name,attachment_type,attachment_size,created_at FROM support_messages WHERE conversation_id=? AND rowid<? ORDER BY rowid DESC LIMIT 300) ORDER BY seq",cid,Number(new URL(req.url).searchParams.get("before")||Number.MAX_SAFE_INTEGER)).all();
    return json({messages:result.results});
  }
  if(action==="read" && method==="POST" && Number.isSafeInteger(b.seq)){
    await sql("INSERT INTO support_reads SELECT ?,?,rowid FROM support_messages WHERE conversation_id=? AND rowid=? ON CONFLICT(user_id,conversation_id) DO UPDATE SET last_seq=MAX(last_seq,excluded.last_seq)",uid,cid,cid,b.seq).run();
    return json({ok:true});
  }
  if(action==="messages" && method==="POST"){
    const body=typeof b.body==="string"?b.body.trim():"";
    if(!body || body.length>5000) return fail(400,"Enter 1–5000 characters");
    const mid=id();
    await db.batch([
      sql("INSERT OR IGNORE INTO support_tickets(id,conversation_id,created_by,assigned_to,subject) VALUES(?,?,?,?,?)",id(),cid,conv.created_by,conv.assigned_to,conv.subject),
      sql("UPDATE support_tickets SET status='open' WHERE conversation_id=? AND status='closed'",cid),
      sql("INSERT INTO support_messages(id,conversation_id,sender_id,body) VALUES(?,?,?,?)",mid,cid,uid,body),
      sql("UPDATE support_conversations SET last_message_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,status='open' WHERE id=?",cid)
    ]);
    return json({id:mid},201);
  }
  if(!admin) return denied();
  if(action==="assign" && method==="PATCH"){
    if(!admin)return denied();
    const to=b.assignedTo||uid;
    if(await sql("SELECT 1 FROM support_calls WHERE conversation_id=? AND ((status='ringing' AND started_at>datetime('now','-1 minute')) OR (status='accepted' AND started_at>datetime('now','-2 hours')))",cid).first())return fail(409,"End the active call before transferring");
    if(!await sql("SELECT 1 FROM support_users u LEFT JOIN support_access a ON u.id=a.user_id WHERE u.id=? AND (u.portal_role='super_admin' OR (u.portal_role='admin' AND a.enabled=1))",to).first()) return denied();
    const result=await sql("UPDATE support_conversations SET assigned_to=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND (?=1 OR assigned_to IS NULL OR assigned_to=?)",to,cid,Number(root),uid).run();
    if(!result.meta.changes) return denied();
    await sql("UPDATE support_tickets SET assigned_to=?,updated_at=CURRENT_TIMESTAMP WHERE conversation_id=?",to,cid).run();
    await audit("conversation.assigned","conversation",cid,{to}).run();
    return json({assignedTo:to});
  }
  if(action==="ticket" && method==="POST"){
    await sql("INSERT OR IGNORE INTO support_tickets(id,conversation_id,created_by,assigned_to,subject) VALUES(?,?,?,?,?)",id(),cid,uid,conv.assigned_to,conv.subject).run();
    return json({ticket:await sql("SELECT * FROM support_tickets WHERE conversation_id=?",cid).first()});
  }
  if(action==="status" && method==="PATCH"){
    if(!admin)return denied();
    if(!["open","in_progress","resolved"].includes(b.status))return fail(400,"Invalid conversation status");
    const next=b.status;
    // support_conversations.status predates the in_progress state and its D1 CHECK
    // constraint accepts pending instead. Expose pending as in_progress in the API.
    const storedConversationStatus=next==="in_progress"?"pending":next;
    await db.batch([
      sql("UPDATE support_conversations SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",storedConversationStatus,cid),
      sql("UPDATE support_tickets SET status=?,updated_at=CURRENT_TIMESTAMP WHERE conversation_id=?",next,cid),
      sql("INSERT INTO support_messages(id,conversation_id,sender_id,body,message_type) VALUES(?,?,?,?, 'system')",id(),cid,uid,"Conversation status changed to "+(next==="in_progress"?"In Progress":next[0].toUpperCase()+next.slice(1))+"."),
      audit("conversation.status_changed","conversation",cid,{status:next})
    ]);
    return json({status:next});
  }
  if((action==="close" || action==="reopen") && method==="PATCH"){
    const closed=action==="close";
    const next=closed?"closed":"open";
    await db.batch([
      sql("UPDATE support_conversations SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",next,cid),
      sql("UPDATE support_tickets SET status=?,updated_at=CURRENT_TIMESTAMP WHERE conversation_id=?",next,cid),
      sql("INSERT INTO support_messages(id,conversation_id,sender_id,body,message_type) VALUES(?,?,?,?, 'system')",id(),cid,uid,closed?"This conversation was closed by KPM Support.":"This conversation was reopened by KPM Support."),
      audit(closed?"conversation.closed":"conversation.reopened","conversation",cid,{status:next})
    ]);
    return json({status:next});
  }
  return fail(405,"Method unavailable");
}

export default {async fetch(req,env,ctx){
  if(ctx?.waitUntil && req.method==="GET" && new URL(req.url).pathname==="/health" && env.SUPPORT_ENV==="production")
    ctx.waitUntil(checkDriveAccess(env).catch(()=>console.warn("Drive readiness check unavailable")));
  const origin=req.headers.get("Origin");
  if(origin && (!origin.startsWith("https://") || !(env.ALLOWED_ORIGINS||"").split(",").map(s=>s.trim()).includes(origin))) return denied();
  let response;
  try{response=req.method==="OPTIONS"?new Response(null,{status:204}):await handle(req,env)}
  catch{response=fail(503,"Support unavailable")}
  if(origin){
    response.headers.set("Vary","Origin");
    response.headers.set("Access-Control-Allow-Origin",origin);
    response.headers.set("Access-Control-Allow-Headers","Authorization, Content-Type");
    response.headers.set("Access-Control-Allow-Methods","GET, POST, PATCH, OPTIONS");
  }
  return response;
}};
