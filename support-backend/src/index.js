const id = () => crypto.randomUUID();
const json = (data,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store","Vary":"Origin"}});
const fail = (status,error) => json({error},status);
const denied = () => fail(403,"Access denied");
const welcome = "Welcome to KPM Private Limited. How can we assist you today?";

async function handle(req,env) {
  const path = new URL(req.url).pathname;
  const method = req.method;
  if(path==="/health") return json({service:"kpm-support",mode:"staging"});
  const origin = env.KPM_AUTH_API_ORIGIN;
  if(!env.DB || !origin || new URL(origin).origin!==origin || !origin.startsWith("https://") ||
     (origin.includes("preview") && env.SUPPORT_ENV!=="staging")) return fail(503,"Support unavailable");
  const authorization = req.headers.get("Authorization")||"";
  if(!/^Bearer [a-f0-9]{64}$/.test(authorization)) return fail(401,"Sign in required");
  const auth = await fetch(origin+"/api/auth/account/me",{
    headers:{authorization,accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(8000)
  });
  if(!auth.ok) return fail(auth.status>=500?503:401,"Session unavailable");
  const {user} = await auth.json();
  if(!user?.id || !["customer","partner","admin"].includes(user.role)) return denied();
  const uid = String(user.id);
  const admin = user.role==="admin";
  const root = admin && user.superAdmin===true;
  const role = root?"super_admin":user.role;
  const db = env.DB;
  const sql = (s,...args) => args.length?db.prepare(s).bind(...args):db.prepare(s);
  await sql("INSERT INTO support_users(id,portal_role,display_name) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET portal_role=excluded.portal_role,display_name=excluded.display_name",uid,role,String(user.name||user.username||role).slice(0,100)).run();
  const access = path==="/api/support/access";
  if(access && !root) return denied();
  if(admin && !root && !await sql("SELECT 1 FROM support_access WHERE user_id=? AND enabled=1",uid).first()) return denied();
  let b={};
  if(["POST","PATCH"].includes(method)){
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
  const base="/api/support/conversations";
  if(path===base && method==="POST"){
    if(admin) return denied();
    const cid=id();
    await db.batch([
      sql("INSERT INTO support_conversations(id,created_by,portal_role,subject) VALUES(?,?,?,?)",cid,uid,role,String(b.subject||"Live support request").slice(0,160)),
      sql("INSERT INTO support_participants VALUES(?,?,?,CURRENT_TIMESTAMP)",cid,uid,role),
      sql("INSERT INTO support_messages(id,conversation_id,sender_id,body,message_type) VALUES(?,?,?,?,'system')",id(),cid,uid,env.WELCOME_MESSAGE||welcome)
    ]);
    return json({id:cid},201);
  }
  const scope=root?"1":admin?"(c.assigned_to IS NULL OR c.assigned_to=?1)":"(c.created_by=?1 AND c.portal_role=?2)";
  const args=root?[]:admin?[uid]:[uid,role];
  if(path===base && method==="GET"){
    const result=await sql(`SELECT c.*,u.display_name AS customer_name,
      (SELECT COUNT(*) FROM support_messages m WHERE m.conversation_id=c.id AND m.sender_id<>?
       AND m.rowid>COALESCE((SELECT last_seq FROM support_reads WHERE user_id=? AND conversation_id=c.id),0)) unread
      FROM support_conversations c JOIN support_users u ON u.id=c.created_by
      WHERE ${scope.replace(/\?\d/g,"?")} ORDER BY c.last_message_at DESC,c.rowid DESC LIMIT 100`,uid,uid,...args).all();
    return json({conversations:result.results});
  }
  const match=path.match(/^\/api\/support\/conversations\/([\w-]+)\/(messages|assign|ticket|read)$/);
  if(!match) return fail(404,"Not found");
  const [,cid,action]=match;
  const conv=await sql("SELECT c.* FROM support_conversations c WHERE "+scope+" AND c.id=?",...args,cid).first();
  if(!conv) return denied();
  if(action==="messages" && method==="GET"){
    const result=await sql("SELECT * FROM (SELECT rowid seq,id,sender_id,body,message_type,created_at FROM support_messages WHERE conversation_id=? ORDER BY rowid DESC LIMIT 300) ORDER BY seq",cid).all();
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
      sql("INSERT INTO support_messages(id,conversation_id,sender_id,body) VALUES(?,?,?,?)",mid,cid,uid,body),
      sql("UPDATE support_conversations SET last_message_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,status='open' WHERE id=?",cid)
    ]);
    return json({id:mid},201);
  }
  if(!admin) return denied();
  if(action==="assign" && method==="PATCH"){
    const to=b.assignedTo||uid;
    if(!root && to!==uid) return denied();
    if(!await sql("SELECT 1 FROM support_users u LEFT JOIN support_access a ON u.id=a.user_id WHERE u.id=? AND (u.portal_role='super_admin' OR (u.portal_role='admin' AND a.enabled=1))",to).first()) return denied();
    const result=await sql("UPDATE support_conversations SET assigned_to=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND (?=1 OR assigned_to IS NULL OR assigned_to=?)",to,cid,Number(root),uid).run();
    if(!result.meta.changes) return denied();
    await audit("conversation.assigned","conversation",cid,{to}).run();
    return json({assignedTo:to});
  }
  if(action==="ticket" && method==="POST"){
    await sql("INSERT OR IGNORE INTO support_tickets(id,conversation_id,created_by,assigned_to,subject) VALUES(?,?,?,?,?)",id(),cid,uid,conv.assigned_to,conv.subject).run();
    return json({ticket:await sql("SELECT * FROM support_tickets WHERE conversation_id=?",cid).first()});
  }
  return fail(405,"Method unavailable");
}

export default {async fetch(req,env){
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
