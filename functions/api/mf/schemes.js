const SOURCE_URL = "https://api.mfapi.in/mf/latest";
const MAX_BYTES = 12582912;

function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...headers } });
}
function isoDate(value) {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(value || "").trim());
  if (!m) return null;
  const day=Number(m[1]), month=Number(m[2]), year=Number(m[3]);
  const d=new Date(Date.UTC(year,month-1,day));
  if (d.getUTCFullYear()!==year || d.getUTCMonth()!==month-1 || d.getUTCDate()!==day) return null;
  return year+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");
}
function category(value) {
  const v=String(value||"").toLowerCase();
  if (v.includes("equity")) return "Equity";
  if (v.includes("hybrid") || v.includes("balanced")) return "Hybrid";
  if (v.includes("index") || v.includes("etf") || v.includes("exchange traded")) return "Index / ETF";
  if (v.includes("debt") || v.includes("money market") || v.includes("liquid") || v.includes("overnight") || v.includes("gilt")) return "Debt";
  return "Other";
}
function normalise(row) {
  const name=String(row.schemeName||"").trim();
  const code=String(row.schemeCode ?? "").trim();
  const nav=Number(row.nav);
  const date=String(row.date||"").trim();
  const dateISO=isoDate(date);
  if (!name || !/^\d{4,8}$/.test(code) || !Number.isFinite(nav) || nav<0 || !dateISO) return null;
  const p=name.match(/\b(Direct Plan|Regular Plan)\b/i);
  const o=name.match(/\b(Growth|IDCW|Dividend|Bonus|Payout|Reinvestment)\b/i);
  const cat=String(row.schemeCategory||"");
  const type=String(row.schemeType||"");
  return { schemeCode:code, schemeName:name, amc:String(row.fundHouse||"").trim(),
    plan:p?(p[1].toLowerCase()==="direct plan"?"Direct Plan":"Regular Plan"):null,
    option:o?o[1]:null, category:category(cat+" "+type),
    schemeGroup:[type,cat].filter(Boolean).join(" · "), nav:nav, navDate:date,
    navDateISO:dateISO, isinDivPayoutOrGrowth:row.isinGrowth||null,
    isinDivReinvestment:row.isinDivReinvestment||null, source:"MFapi.in (AMFI NAV mirror)" };
}
export async function onRequest({request}) {
  if (request.method!=="GET") return json({error:"Method not allowed"},405,{Allow:"GET"});
  try {
    const upstream=await fetch(SOURCE_URL,{headers:{Accept:"application/json","User-Agent":"Corbitrage-MF-Explorer/1.0"},signal:AbortSignal.timeout(20000)});
    if (!upstream.ok) return json({error:"NAV data provider is temporarily unavailable",code:"MF_SOURCE_UNAVAILABLE"},502,{"Cache-Control":"no-store"});
    const declared=Number(upstream.headers.get("content-length")||0);
    if (declared>MAX_BYTES) return json({error:"NAV data response exceeded size limit"},502,{"Cache-Control":"no-store"});
    const body=await upstream.text();
    if (new TextEncoder().encode(body).byteLength>MAX_BYTES) return json({error:"NAV data response exceeded size limit"},502,{"Cache-Control":"no-store"});
    const raw=JSON.parse(body);
    const rows=Array.isArray(raw)?raw:(Array.isArray(raw?.data)?raw.data:null);
    if (!rows) return json({error:"NAV provider returned an unexpected response format"},502,{"Cache-Control":"no-store"});
    const schemes=rows.map(normalise).filter(Boolean);
    if (!schemes.length) return json({error:"NAV provider returned no valid scheme records"},502,{"Cache-Control":"no-store"});
    const latest=schemes.reduce((best,s)=>!best||s.navDateISO>best.navDateISO?s:best,null);
    return json({source:"MFapi.in",sourceUrl:SOURCE_URL,sourceNote:"MFapi.in is a third-party API describing its NAV dataset as an AMFI-sourced mirror. Verify important values against AMFI or the relevant AMC.",fetchedAt:new Date().toISOString(),count:schemes.length,latestNavDate:latest.navDate,schemes:schemes,disclaimer:"Mutual fund NAV is published periodically, not tick-by-tick. The reported date is the NAV date supplied by the provider. This factual data is not investment advice or proof of scheme availability."},200,{"Cache-Control":"public, max-age=300, s-maxage=900"});
  } catch {
    return json({error:"Could not fetch or validate NAV data. Please retry shortly.",code:"MF_SOURCE_ERROR"},502,{"Cache-Control":"no-store"});
  }
}