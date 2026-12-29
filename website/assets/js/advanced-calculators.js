(function(){ "use strict";
function money(n){return "₹"+Math.round(n).toLocaleString("en-IN");}
function read(id){var el=document.getElementById(id),v=Number(el&&el.value);return Number.isFinite(v)?v:NaN;}
var step=document.getElementById("stepup-form");
if(step)step.addEventListener("submit",function(e){e.preventDefault();var p=read("stepup-monthly"),inc=read("stepup-increase"),annual=read("stepup-return"),years=read("stepup-years"),out=document.getElementById("stepup-result");
if(!(p>0&&inc>=0&&inc<=100&&annual>-100&&annual<=100&&years>=1&&years<=50)){out.textContent="Please check the values entered.";return;}
var r=Math.pow(1+annual/100,1/12)-1,total=0,invested=0;
for(var y=0;y<years;y++){var monthly=p*Math.pow(1+inc/100,y);for(var m=0;m<12;m++){total=(total+monthly)*(1+r);invested+=monthly;}}
out.textContent="Illustrative value: "+money(total)+" · Total invested: "+money(invested)+" · Illustrative gain: "+money(total-invested)+". Assumes monthly contributions at month-end and a constant effective monthly rate.";});
var inf=document.getElementById("inflation-form");
if(inf)inf.addEventListener("submit",function(e){e.preventDefault();var amount=read("inflation-current"),rate=read("inflation-rate"),years=read("inflation-years"),out=document.getElementById("inflation-result");
if(!(amount>0&&rate>=0&&rate<=50&&years>=1&&years<=60)){out.textContent="Please check the values entered.";return;}
var future=amount*Math.pow(1+rate/100,years);out.textContent="Estimated future cost: "+money(future)+" · Increase over today's cost: "+money(future-amount)+". This is a mathematical illustration using a constant assumed inflation rate.";});
})();