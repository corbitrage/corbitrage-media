const DAY_MS = 86400000;
const iso = value => {
  const text=String(value||"").trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(text)){
    const d=new Date(text+"T00:00:00Z");
    return Number.isNaN(d.getTime())?null:d.toISOString().slice(0,10);
  }
  const m=/^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(text);
  if(!m)return null;
  const months=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const month=months.findIndex(x=>x.toLowerCase()===m[2].toLowerCase());
  if(month<0)return null;
  const d=new Date(Date.UTC(Number(m[3]),month,Number(m[1])));
  return d.getUTCFullYear()===Number(m[3])&&d.getUTCMonth()===month&&d.getUTCDate()===Number(m[1])?d.toISOString().slice(0,10):null;
};
const cleanRows = rows => (Array.isArray(rows)?rows:[]).map(x=>({date:iso(x?.date),value:Number(x?.nav??x?.value)})).filter(x=>x.date&&Number.isFinite(x.value)&&x.value>0).sort((a,b)=>a.date.localeCompare(b.date)).filter((x,i,a)=>i===0||x.date!==a[i-1].date);
const pct = x => Number.isFinite(x)?Number((x*100).toFixed(2)):null;
const mean = a => a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const stdev = a => {if(a.length<2)return null;const m=mean(a);return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1));};
function periodMetrics(rows,years){
  const end=rows.at(-1);if(!end)return null;
  const d=new Date(end.date+"T00:00:00Z");d.setUTCFullYear(d.getUTCFullYear()-years);
  const target=d.toISOString().slice(0,10);
  let base=null;for(const r of rows){if(r.date<=target)base=r;else break;}
  if(!base)return null;
  const gap=(Date.parse(target+"T00:00:00Z")-Date.parse(base.date+"T00:00:00Z"))/DAY_MS;
  if(gap>7)return null;
  const sample=rows.filter(r=>r.date>=base.date&&r.date<=end.date);
  if(sample.length<Math.max(100,years*180))return null;
  const daily=[];
  for(let i=1;i<sample.length;i++)daily.push(sample[i].value/sample[i-1].value-1);
  const vol=stdev(daily)*Math.sqrt(252);
  let peak=sample[0].value,maxDD=0;
  for(const r of sample){peak=Math.max(peak,r.value);maxDD=Math.min(maxDD,r.value/peak-1);}
  const downside=daily.filter(x=>x<0);
  const downsideDev=downside.length?Math.sqrt(downside.reduce((s,x)=>s+x*x,0)/daily.length)*Math.sqrt(252):0;
  const elapsed=(Date.parse(end.date+"T00:00:00Z")-Date.parse(base.date+"T00:00:00Z"))/DAY_MS;
  const cagr=Math.pow(end.value/base.value,365.25/elapsed)-1;
  return {years,from:base.date,to:end.date,observations:sample.length,cagr:pct(cagr),annualisedVolatility:pct(vol),maxDrawdown:pct(maxDD),downsideDeviation:pct(downsideDev)};
}
function relativeMetrics(fundRows,indexRows){
  const index=new Map(indexRows.map(r=>[r.date,r.value]));
  const pairs=fundRows.filter(r=>index.has(r.date)).map(r=>({date:r.date,fund:r.value,index:index.get(r.date)}));
  if(pairs.length<250)return null;
  const fr=[],ir=[];
  for(let i=1;i<pairs.length;i++){fr.push(pairs[i].fund/pairs[i-1].fund-1);ir.push(pairs[i].index/pairs[i-1].index-1);}
  const active=fr.map((x,i)=>x-ir[i]),iv=stdev(ir),fv=stdev(fr),fm=mean(fr),im=mean(ir);
  // Sample covariance uses N - 1, matching stdev() above.
  const cov=ir.length>1?fr.reduce((sum,x,i)=>sum+(x-fm)*(ir[i]-im),0)/(ir.length-1):null;
  const beta=iv&&iv>0?cov/(iv*iv):null,te=stdev(active)*Math.sqrt(252),tracking=mean(active)*252;
  const elapsedDays=(Date.parse(pairs.at(-1).date+"T00:00:00Z")-Date.parse(pairs[0].date+"T00:00:00Z"))/DAY_MS;
  const indexCagr=elapsedDays>0?(pairs.at(-1).index/pairs[0].index)**(365.25/elapsedDays)-1:null;
  const fundCagr=elapsedDays>0?(pairs.at(-1).fund/pairs[0].fund)**(365.25/elapsedDays)-1:null;
  return {benchmarkObservations:pairs.length,benchmarkCagr:pct(indexCagr),fundCagr:pct(fundCagr),annualisedActiveReturn:pct(tracking),trackingError:pct(te),beta:beta===null?null:Number(beta.toFixed(2)),informationRatio:te>0?Number((tracking/te).toFixed(2)):null};
}
export function calculateRiskProfile(navInput,benchmarkInput=[]){
  const nav=cleanRows(navInput),benchmark=cleanRows(benchmarkInput);
  if(nav.length<100)return {available:false,reason:"Insufficient clean historical NAV observations.",periods:{}};
  for(let i=1;i<nav.length;i++){const ratio=nav[i].value/nav[i-1].value;if(ratio>2||ratio<0.5)return {available:false,reason:"A possible unit split or extreme NAV discontinuity was detected. Corporate-action-adjusted history is required before calculating risk metrics.",periods:{}};}
  const periods={"1Y":periodMetrics(nav,1),"3Y":periodMetrics(nav,3),"5Y":periodMetrics(nav,5)};
  const latest=nav.at(-1);
  const benchmarkMatched=benchmark.length?relativeMetrics(nav,benchmark):null;
  return {available:true,asOfDate:latest.date,observations:nav.length,periods,benchmark:benchmarkMatched};
}
