/* Corbitrage NAV Explorer — read-only search against the AMFI NAV feed. */
(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    var form=document.getElementById("nav-search-form"), input=document.getElementById("nav-search");
    var output=document.getElementById("nav-results"), status=document.getElementById("nav-status");
    if(!form||!input||!output||!status)return;
    var currentPage=1,currentQuery="";
    function node(tag,cls,text){var el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el;}
    function render(rows){
      output.replaceChildren(); if(!rows.length)return;
      var list=node("div","nav-result-list");
      rows.forEach(function(row){
        var card=node("article","nav-result-card"), title=node("h3","",row.schemeName);
        var meta=[row.plan,row.option,"Scheme code "+row.schemeCode].filter(Boolean).join(" · ");
        card.append(title,node("p","small",meta),node("strong","nav-value","₹"+Number(row.nav).toLocaleString("en-IN",{minimumFractionDigits:4,maximumFractionDigits:4})),node("p","small","NAV date: "+row.navDate));
        list.appendChild(card);
      }); output.appendChild(list);
    }
    function pager(data){
      var box=node("div","nav-pagination");box.setAttribute("aria-label","NAV search result pages");
      var prev=node("button","btn ghost","Previous");prev.type="button";prev.disabled=data.page<=1;
      prev.addEventListener("click",function(){currentPage--;search(currentQuery);});
      var next=node("button","btn ghost","Next");next.type="button";next.disabled=data.page>=data.totalPages;
      next.addEventListener("click",function(){currentPage++;search(currentQuery);});
      box.append(prev,node("span","small","Page "+data.page+" of "+Math.max(1,data.totalPages)),next);output.appendChild(box);
    }
    async function search(query){
      output.replaceChildren();var button=form.querySelector("button[type=submit]");
      button.disabled=true;status.textContent="Searching the latest available AMFI NAV data…";status.className="status ok";
      try{
        var response=await fetch("/api/nav?q="+encodeURIComponent(query)+"&page="+currentPage+"&pageSize=25",{method:"GET",headers:{"Accept":"application/json"},credentials:"same-origin"});
        var data=await response.json();if(!response.ok)throw new Error(data.error||"NAV search is temporarily unavailable.");
        render(data.results||[]);
        if(data.totalMatches){
          var start=(data.page-1)*data.pageSize+1,end=start+data.count-1;
          status.textContent="Showing "+start+"–"+end+" of "+data.totalMatches+" matching scheme(s). Source: AMFI. Retrieved "+new Date(data.fetchedAt).toLocaleString("en-IN")+". Check each NAV date before relying on the figure.";
          status.className="status ok";if(data.totalPages>1)pager(data);
        }else{status.textContent=data.message||"No matching schemes found.";status.className="status bad";}
      }catch(error){status.textContent=error.message||"NAV search is temporarily unavailable. Please try again.";status.className="status bad";}
      finally{button.disabled=false;}
    }
    form.addEventListener("submit",function(event){
      event.preventDefault();var query=input.value.trim();
      if(query.length<3){status.textContent="Enter at least 3 characters to search.";status.className="status bad";input.focus();return;}
      currentQuery=query;currentPage=1;search(query);
    });
  });
})();