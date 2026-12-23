import { parseAmfi } from "../../lib/amfi-parser.mjs";
import { calculateRiskProfile } from "../../lib/mf-risk.mjs";

const AMFI_URLS=["https://portal.amfiindia.com/spages/NAVAll.txt","https://www.amfiindia.com/spages/NAVAll.txt"];
const MF_BASE="https://api.tigzig.com/mf/v1";
const NIFTY="https://www.niftyindices.com/Backpage.aspx/getTotalReturnIndexString";
const MAX_BYTES=18*1024*1024, TIMEOUT=20000;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff","Cache-Control":status===200?"public, max-age=1800, s-maxage=3600":"no-store"}});}
async function text(url,options={}){
 const r=await fetch(url,{...options,signal:AbortSignal.timeout(TIMEOUT),headers:{"User-Agent":"Corbitrage-MF-Explorer/1.0",Accept:"application/json, text/plain",...(options.headers||{})}});
 if(!r.ok)throw new Error("Upstream HTTP "+r.status);
 const t=await r.text();if(new TextEncoder().encode(t).byteLength>MAX_BYTES)throw new Error("Upstream response too large");return t;
}
async function amfi(){
 let last;for(const url of AMFI_URLS){try{return {rows:parseAmfi(await text(url)),url};}catch(e){last=e;}}
 throw last||new Error("AMFI unavailable");
}
function parseDate(s){const m=/^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(String(s||""));if(!m)return null;const months=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];const n=months.findIndex(x=>x.toLowerCase()===m[2].toLowerCase());if(n<0)return null;return new Date(Date.UTC(+m[3],n,+m[1])).toISOString().slice(0,10);}
function chunks(start,end){const out=[];let cursor=new Date(start+"T00:00:00Z");const finish=new Date(end+"T00:00:00Z");while(cursor<finish){const next=new Date(cursor);next.setUTCDate(next.getUTCDate()+360);const stop=next<finish?next:finish;out.push([cursor.toISOString().slice(0,10),stop.toISOString().slice(0,10)]);cursor=new Date(stop);cursor.setUTCDate(cursor.getUTCDate()+1);}return out;}
async function niftyHistory(benchmarkName,start,end){
 const map=await (await fetch("https://iislliveblob.niftyindices.com/assets/json/IndexMapping.json",{signal:AbortSignal.timeout(TIMEOUT)})).json();
 const normalized=String(benchmarkName||"").toUpperCase().replace(/\b(NET )?TOTAL RETURN INDEX\b|\bTRI\b|\s*\(TRI\)/g,"").replace(/[^A-Z0-9]+/g," ").trim();
 const candidate=(map||[]).find(x=>String(x.Trading_Index_Name||"").toUpperCase().replace(/[^A-Z0-9]+/g," ").trim()===normalized||String(x.Index_long_name||"").toUpperCase().replace(/[^A-Z0-9]+/g," ").trim()===normalized);
 if(!candidate)return {rows:[],name:null,reason:"Benchmark name could not be matched exactly to the NSE Indices catalogue."};
 const indexName=String(candidate.Trading_Index_Name||candidate.Index_long_name||"").toUpperCase();
 const rows=[];
 for(const [from,to] of chunks(start,end)){
  const fmt=d=>{const [y,m,day]=d.split("-").map(Number);const months=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];return String(day).padStart(2,"0")+" "+months[m-1]+" "+y;};
  const cinfo="{'name':'"+indexName.replace(/'/g,"")+"','startDate':'"+fmt(from)+"','endDate':'"+fmt(to)+"','indexName':'"+indexName.replace(/'/g,"")+"'}";
  const raw=JSON.parse(await text(NIFTY,{method:"POST",headers:{"Content-Type":"application/json; charset=UTF-8","X-Requested-With":"XMLHttpRequest","Referer":"https://www.niftyindices.com/reports/historical-data","Origin":"https://www.niftyindices.com"},body:JSON.stringify({cinfo})}));
  const data=typeof raw.d==="string"?JSON.parse(raw.d):raw.d;
  for(const x of Array.isArray(data)?data:[]){const date=parseDate(x.Date),value=Number(x.TotalReturnsIndex);if(date&&Number.isFinite(value)&&value>0)rows.push({date,value});}
 }
 return {rows,name:indexName,reason:rows.length?"Matched official NSE Indices Total Return Index history.":"NSE Indices returned no TRI observations."};
}
export async function onRequest({request}){
 if(request.method!=="GET")return json({error:"Method not allowed"},405);
 const code=new URL(request.url).searchParams.get("schemeCode")||"";
 if(!/^\d{4,8}$/.test(code))return json({error:"A valid AMFI scheme code is required."},400);
 try{
  const official=await amfi();
  const scheme=official.rows.find(x=>String(x.schemeCode)===code);
  const empanelled=[/axis/i,/canara\\s+robeco/i,/hdfc/i,/icici\\s+prudential/i,/nippon/i,/\\bsbi\\b/i,/tata/i];
  const eligible=scheme&&empanelled.some(pattern=>pattern.test(String(scheme.amc||"")));
  if(!eligible||!/regular/i.test(String(scheme.plan||""))||!/growth/i.test(String(scheme.option||"")))return json({available:false,reason:"Analysis is limited to current Regular Plan Growth records from Corbitrage’s empanelled AMCs."},200);
  const detailsResponse=await fetch(MF_BASE+"/schemes/"+encodeURIComponent(code)+"/details?view=compact",{signal:AbortSignal.timeout(TIMEOUT)});
  const details=detailsResponse.ok?await detailsResponse.json():null;
  const meta=details?.data||{};
  const benchmarkName=meta.amfi_daily?.benchmark||meta.ssd?.benchmark_tier1_std||null;
  const endDate=parseDate(scheme.navDate);
  const startDate=new Date(endDate+"T00:00:00Z");startDate.setUTCFullYear(startDate.getUTCFullYear()-5);const since=startDate.toISOString().slice(0,10);
  const navResponse=await fetch(MF_BASE+"/nav?scheme="+encodeURIComponent(code)+"&since="+since+"&to="+endDate,{signal:AbortSignal.timeout(TIMEOUT)});
  if(!navResponse.ok)throw new Error("Historical NAV provider unavailable");
  const navData=await navResponse.json();
  if(String(navData.scheme_code||code)!==code||!Array.isArray(navData.data))throw new Error("Historical NAV identity did not match requested AMFI code");
  const orderedHistory=[...navData.data].sort((a,b)=>String(a.date||"").localeCompare(String(b.date||"")));
  const latest=orderedHistory.at(-1),latestDate=latest?.date,latestNav=Number(latest?.nav);
  if(latestDate!==endDate||!Number.isFinite(latestNav)||Math.abs(latestNav-Number(scheme.nav))>0.00005)return json({available:false,reason:"Historical provider latest NAV/date did not reconcile to the current AMFI record. Analysis withheld."},200);
  let benchmark={rows:[],name:null,reason:"Benchmark TRI unavailable or not matched."};
  if(benchmarkName)benchmark=await niftyHistory(benchmarkName,since,endDate);
  const profile=calculateRiskProfile(navData.data,benchmark.rows);
  return json({schemeCode:code,available:profile.available,schemeName:scheme.schemeName,amc:scheme.amc,category:scheme.category,asOfDate:endDate,navSource:"AMFI",historySource:"TigZig AMFI NAV archive; latest NAV/date reconciled to AMFI",benchmark:{name:benchmarkName,matchedName:benchmark.name,source:"NSE Indices TRI",available:!!profile.benchmark,reason:benchmark.reason,...(profile.benchmark||{})},metadata:{riskometer:meta.amfi_daily?.riskometer||meta.ssd?.riskometer_level||null,aumCr:meta.amfi_daily?.fund_aum_cr_all_plans??null,aumDate:meta.amfi_daily?.aum_date||null,regularTer:meta.ter?.regular??null,terDate:meta.ter?.date||null},metrics:profile.periods,observations:profile.observations,disclaimer:"Historical risk and return statistics; not a forecast or personalised recommendation. Benchmark comparison is shown only when the filed benchmark matches an NSE Indices TRI series."});
 }catch(error){return json({available:false,error:"Scheme analysis is temporarily unavailable.",reason:error instanceof Error?error.message:"Upstream data error"},502);}
}
