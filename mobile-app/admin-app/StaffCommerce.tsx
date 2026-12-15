import React,{useEffect,useRef,useState} from "react";
import {Text,TextInput,TouchableOpacity,View,StyleSheet} from "react-native";
declare const process:{env:{EXPO_PUBLIC_KPM_API_URL?:string}};
export type StaffSession={token:string;role:"admin"|"partner";expiresAt:number};
type Item={variantId:string;name:string;quantity:number;unitPriceMinor:number};
type Order={id:string;status:string;totalMinor:number;items:Item[]};
type Stock={variantId:string;name:string;quantity:number;productStatus:string};
async function call<T>(session:StaffSession,path:string,method="GET",body?:object):Promise<T>{
 if(session.expiresAt<=Date.now())throw new Error("Staff session expired.");
 const url=new URL(process.env.EXPO_PUBLIC_KPM_API_URL||"");
 if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw new Error("API origin not configured.");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
 const response=await fetch(url.origin+"/api/commerce/"+path,{method,headers:{Accept:"application/json",Authorization:"Bearer "+session.token,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined,signal:controller.signal});
 if(!response.ok)throw new Error(response.status===409?"Data changed. Refresh and retry.":response.status===503?"Commerce is not enabled yet.":response.status===401||response.status===403?"Verified staff access required.":"Unable to complete operation.");
 return await response.json() as T;
 }finally{clearTimeout(timer);}
}
export default function StaffCommerce({session,mode}:{session:StaffSession|null;mode:"inventory"|"orders"}){
 const [stock,setStock]=useState<Stock[]>([]),[orders,setOrders]=useState<Order[]>([]),[draft,setDraft]=useState<Record<string,string>>({}),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const lock=useRef(false), current=useRef(session?.token);current.current=session?.token;
 const refresh=async()=>{if(!session)return;const token=session.token;
 try{if(mode==="inventory"){const data=await call<{data:Stock[]}>(session,"inventory?limit=100");if(current.current===token){setStock(data.data);setDraft({});}}else{const data=await call<{data:Order[]}>(session,"orders?limit=100");if(current.current===token)setOrders(data.data);}if(current.current===token)setError("");}catch(e){if(current.current===token)setError(e instanceof Error?e.message:"Request failed.");}};
 useEffect(()=>{setStock([]);setOrders([]);setDraft({});setError("");if(session)void refresh();},[session,mode]);
 const write=async(path:string,body:object)=>{if(!session||lock.current)return;const token=session.token;lock.current=true;setBusy(true);try{await call(session,path,"PATCH",body);await refresh();}catch(e){if(current.current===token)setError(e instanceof Error?e.message:"Update failed.");}finally{lock.current=false;setBusy(false);}};
 if(!session)return <View style={s.card}><Text style={s.title}>{mode==="inventory"?"Live inventory":"Live order requests"}</Text><Text style={s.body}>Locked until verified staff authentication is connected. No sample data or preview sign-in can modify live records.</Text></View>;
 return <View style={s.card}><Text style={s.title}>{mode==="inventory"?"Available inventory":"Order requests"}</Text><TouchableOpacity disabled={busy} onPress={()=>void refresh()}><Text style={s.action}>Refresh</Text></TouchableOpacity>{error?<Text style={s.body}>{error}</Text>:null}{mode==="inventory"?stock.map(x=><View key={x.variantId} style={s.line}><Text style={s.title}>{x.name}</Text><Text style={s.body}>Available: {x.quantity} · {x.productStatus}</Text><TextInput accessibilityLabel={"New available stock for "+x.name} keyboardType="number-pad" editable={!busy} value={draft[x.variantId]??String(x.quantity)} onChangeText={v=>setDraft(d=>({...d,[x.variantId]:v}))} style={s.input}/><TouchableOpacity disabled={busy} onPress={()=>{const raw=draft[x.variantId]??String(x.quantity);if(!/^\d{1,7}$/.test(raw)||Number(raw)>1000000){setError("Enter a whole quantity from 0 to 1,000,000.");return;}void write("inventory",{variantId:x.variantId,expectedQuantity:x.quantity,quantity:Number(raw)});}}><Text style={s.action}>Update available stock</Text></TouchableOpacity></View>):orders.map(o=><View key={o.id} style={s.line}><Text style={s.title}>{o.id.slice(0,8)} · {o.status}</Text>{o.items.map(i=><Text key={i.variantId} style={s.body}>{i.name||"Product"} × {i.quantity}</Text>)}<Text style={s.body}>₹{(o.totalMinor/100).toFixed(2)}</Text>{session.role==="admin"&&(o.status==="requested"||o.status==="accepted")?(o.status==="requested"?["accepted","rejected","cancelled"]:["cancelled"]).map(status=><TouchableOpacity disabled={busy} key={status} onPress={()=>void write("orders/"+encodeURIComponent(o.id),{status})}><Text style={s.action}>{status==="accepted"?"Approve request":status==="rejected"?"Reject request":"Cancel request"}</Text></TouchableOpacity>):null}</View>)}<Text style={s.body}>Order approval does not collect payment or initiate dispatch.</Text></View>;
}
const s=StyleSheet.create({card:{padding:16,marginVertical:12,backgroundColor:"#FFF",borderRadius:16},title:{fontSize:17,fontWeight:"700",color:"#123D2D"},body:{fontSize:14,color:"#52655A",marginVertical:6},action:{fontSize:15,fontWeight:"700",color:"#1D5941",paddingVertical:10},line:{borderTopWidth:1,borderColor:"#E4EDE4",paddingVertical:12},input:{borderWidth:1,borderColor:"#AAB8AE",padding:12,borderRadius:8}});
