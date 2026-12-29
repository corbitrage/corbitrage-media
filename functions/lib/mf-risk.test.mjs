import test from "node:test";
import assert from "node:assert/strict";
import { calculateRiskProfile } from "./mf-risk.mjs";
function series(days,start=100,step=0.001){const out=[];let v=start;const d=new Date("2021-01-01T00:00:00Z");for(let i=0;i<days;i++){d.setUTCDate(d.getUTCDate()+1);if(d.getUTCDay()!==0&&d.getUTCDay()!==6){v*=1+step;out.push({date:d.toISOString().slice(0,10),nav:v});}}return out;}
test("computes risk and return metrics from valid NAV history",()=>{const rows=series(1500);const result=calculateRiskProfile(rows);assert.equal(result.available,true);assert.ok(result.periods["1Y"]);assert.ok(result.periods["3Y"]);assert.ok(result.periods["1Y"].annualisedVolatility>=0);assert.ok(result.periods["1Y"].maxDrawdown<=0);});
test("withholds metrics when history is too short",()=>{assert.equal(calculateRiskProfile(series(50)).available,false);});
test("computes relative metrics only when benchmark observations overlap",()=>{const fund=series(1500),index=series(1500,100,0.0007);const result=calculateRiskProfile(fund,index);assert.ok(result.benchmark);assert.ok(result.benchmark.trackingError>=0);});

test("withholds analysis when a possible unit split discontinuity appears",()=>{const rows=series(300);rows.push({date:"2022-02-01",nav:1});const result=calculateRiskProfile(rows);assert.equal(result.available,false);assert.match(result.reason,/unit split/i);});

test("identical fund and benchmark histories produce exact beta of 1.00",()=>{const rows=[];let value=100;let n=0;const d=new Date("2021-01-01T00:00:00Z");for(let i=0;i<1500;i++){d.setUTCDate(d.getUTCDate()+1);if(d.getUTCDay()!==0&&d.getUTCDay()!==6){value*=1+[0.001,0.002,0.0005,0.0015,0.0008][n%5];rows.push({date:d.toISOString().slice(0,10),nav:value});n++;}}const result=calculateRiskProfile(rows,rows);assert.equal(result.benchmark.beta,1);});
