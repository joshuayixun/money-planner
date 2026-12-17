const DEFAULT_CATEGORIES = {
  expense: ["Food & Beverage","Transportation","Shopping","Education","Entertainment","Health","Accommodation","Personal Care","Sports","Bills","Others"],
  income: ["Salary","Allowance","Scholarship","Part-time Job","Freelance","Gift","Investment","Others"]
};
const STORE_KEY = "moneyTracker_v1";
let state = loadState();
let currentType = "expense";
const $ = id => document.getElementById(id);
const money = n => "RM " + Number(n||0).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2});
const todayISO = () => new Date().toISOString().slice(0,10);
const monthKey = d => (d||"").slice(0,7);
const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function loadState(){
  try { const s=JSON.parse(localStorage.getItem(STORE_KEY)); if(s) return {...s,categories:s.categories||structuredClone(DEFAULT_CATEGORIES),accounts:s.accounts||[],transactions:s.transactions||[],budgets:s.budgets||{}}; } catch(e){}
  return {accounts:[{id:"cash",name:"Cash",type:"Cash",opening:0,payments:["Cash"]},{id:"bank",name:"Maybank",type:"Bank account",opening:0,payments:["Debit card","DuitNow QR","Online banking"]},{id:"tng",name:"TNG eWallet",type:"E-wallet",opening:0,payments:["TNG QR","TNG eWallet"]}],transactions:[],categories:structuredClone(DEFAULT_CATEGORIES),budgets:{}};
}
function save(){localStorage.setItem(STORE_KEY,JSON.stringify(state));}
function totalIncome(month=null){return state.transactions.filter(t=>t.type==="income"&&(!month||monthKey(t.date)===month)).reduce((a,t)=>a+t.amount,0)}
function totalExpense(month=null){return state.transactions.filter(t=>t.type==="expense"&&(!month||monthKey(t.date)===month)).reduce((a,t)=>a+t.amount,0)}
function accountBalance(a){return a.opening+state.transactions.filter(t=>t.accountId===a.id).reduce((sum,t)=>sum+(t.type==="income"?t.amount:-t.amount),0)}
function totalBalance(){return state.accounts.reduce((sum,a)=>sum+accountBalance(a),0)}
function currentMonth(){return todayISO().slice(0,7)}
function fmtDate(d){return d?new Date(d+"T00:00:00").toLocaleDateString("en-MY",{day:"2-digit",month:"short",year:"numeric"}):"—"}
function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2400)}
function go(page){document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+page));document.querySelectorAll(".nav-link[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));$("pageCrumb").textContent=page[0].toUpperCase()+page.slice(1);$("sidebar").classList.remove("open");renderAll()}
document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.page)));
$("mobileMenu").onclick=()=>$("sidebar").classList.toggle("open");
$("todayLabel").textContent=new Date().toLocaleDateString("en-MY",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
function openModal(id){$(id).classList.add("show")}
function closeModal(id){$(id).classList.remove("show")}
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>closeModal(b.dataset.close));
document.querySelectorAll(".modal-backdrop").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)closeModal(m.id)}));
function fillSelects(){
  $("category").innerHTML=(state.categories[currentType]||[]).map(c=>`<option>${esc(c)}</option>`).join("");
  $("account").innerHTML=state.accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
  updatePayments();
  $("budgetCategory").innerHTML=state.categories.expense.map(c=>`<option>${esc(c)}</option>`).join("");
}
function updatePayments(){
  const acc=state.accounts.find(a=>a.id===$("account").value)||state.accounts[0];
  const opts=acc?.payments?.length?acc.payments:["Other"];
  $("payment").innerHTML=opts.map(p=>`<option>${esc(p)}</option>`).join("");
}
$("account").addEventListener("change",updatePayments);
function setType(type){
  currentType=type;$("transactionType").value=type;
  document.querySelectorAll(".type-option").forEach(b=>b.classList.toggle("selected",b.dataset.type===type));
  fillSelects();
  $("modalTitle").textContent=type==="expense"?"Add expense":"Add income";
}
document.querySelectorAll(".type-option").forEach(b=>b.onclick=()=>setType(b.dataset.type));
function openTransaction(type="expense",tx=null){
  setType(type);fillSelects();$("transactionForm").reset();$("date").value=todayISO();$("editId").value="";
  if(tx){$("editId").value=tx.id;$("amount").value=tx.amount;$("date").value=tx.date;$("category").value=tx.category;$("merchant").value=tx.merchant;$("location").value=tx.location||"";$("account").value=tx.accountId;updatePayments();$("payment").value=tx.payment;$("notes").value=tx.notes||"";$("modalTitle").textContent="Edit transaction"}
  openModal("transactionModal");
}
$("quickAdd").onclick=()=>openTransaction();$("transactionAdd").onclick=()=>openTransaction();
$("transactionForm").onsubmit=e=>{
  e.preventDefault();const id=$("editId").value;
  const tx={id:id||("t"+Date.now()),type:currentType,amount:Number($("amount").value),date:$("date").value,category:$("category").value,merchant:$("merchant").value.trim(),location:$("location").value.trim(),accountId:$("account").value,payment:$("payment").value,notes:$("notes").value.trim()};
  if(!tx.accountId){toast("Please add an account first.");return}
  if(id){const i=state.transactions.findIndex(t=>t.id===id);if(i>=0)state.transactions[i]=tx}else state.transactions.push(tx);
  save();closeModal("transactionModal");renderAll();toast(id?"Transaction updated":"Transaction saved");
};
$("addAccountBtn").onclick=()=>{$("accountForm").reset();$("openingBalance").value=0;openModal("accountModal")};
$("accountForm").onsubmit=e=>{
  e.preventDefault();const name=$("accountName").value.trim();if(!name)return;
  const id="a"+Date.now();const payment=$("newPayment").value.trim();
  state.accounts.push({id,name,type:$("accountType").value,opening:Number($("openingBalance").value),payments:[payment||name]});
  save();closeModal("accountModal");renderAll();toast("Account added");
};
$("addBudgetBtn").onclick=()=>{fillSelects();openModal("budgetModal")};
$("budgetForm").onsubmit=e=>{e.preventDefault();state.budgets[$("budgetCategory").value]=Number($("budgetAmount").value);save();closeModal("budgetModal");renderAll();toast("Budget saved")};
function transactionIcon(t){return t.type==="income"?"↗":"↘"}
function rowHTML(t,withDelete=false){
 const a=state.accounts.find(x=>x.id===t.accountId);
 return `<tr><td><div class="transaction-name"><span class="transaction-symbol ${t.type}">${transactionIcon(t)}</span><span>${esc(t.merchant)}<small style="display:block;color:#a3ada6;font-weight:400;margin-top:3px">${esc(t.notes||t.payment)}</small></span></div></td><td>${fmtDate(t.date)}</td>${withDelete?`<td>${esc(t.location||"—")}</td>`:""}<td>${esc(a?.name||"Deleted account")}<small style="display:block;color:#a3ada6;margin-top:3px">${esc(t.payment)}</small></td><td>${esc(t.category)}</td><td class="right ${t.type==="income"?"amount-income":"amount-expense"}">${t.type==="income"?"+":"−"}${money(t.amount)}</td>${withDelete?`<td><button class="delete-btn" title="Edit" onclick="editTransaction('${t.id}')">✎</button> <button class="delete-btn" title="Delete" onclick="deleteTransaction('${t.id}')">×</button></td>`:""}</tr>`;
}
function renderDashboard(){
 const m=currentMonth(),inc=totalIncome(m),exp=totalExpense(m);
 $("dashBalance").textContent=money(totalBalance());$("dashIncome").textContent=money(inc);$("dashExpense").textContent=money(exp);$("dashSavings").textContent=money(inc-exp);
 const tx=[...state.transactions].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
 $("recentRows").innerHTML=tx.length?tx.map(t=>rowHTML(t)).join():'<tr><td colspan="5" class="table-empty">No transactions yet. Add your first one!</td></tr>';
 const cats={};state.transactions.filter(t=>t.type==="expense"&&monthKey(t.date)===m).forEach(t=>cats[t.category]=(cats[t.category]||0)+t.amount);
 const entries=Object.entries(cats).sort((a,b)=>b[1]-a[1]);const max=entries[0]?.[1]||1;
 $("categoryBreakdown").innerHTML=entries.length?entries.slice(0,6).map(([c,v])=>`<div><div class="category-item-top"><span>${esc(c)}</span><span>${money(v)}</span></div><div class="progress-track"><div class="progress-fill" style="width:${v/max*100}%"></div></div></div>`).join(""):'<div class="empty-state">Your category breakdown will appear here.</div>';
 const weeks=[0,1,2,3].map(i=>{const days=state.transactions.filter(t=>monthKey(t.date)===m&&Math.min(3,Math.floor((Number(t.date.slice(8,10))-1)/7))===i);return {inc:days.filter(t=>t.type==="income").reduce((s,t)=>s+t.amount,0),exp:days.filter(t=>t.type==="expense").reduce((s,t)=>s+t.amount,0)}});
 const maxVal=Math.max(1,...weeks.flatMap(w=>[w.inc,w.exp]));
 $("cashFlowChart").innerHTML=state.transactions.some(t=>monthKey(t.date)===m)?weeks.map(w=>`<div class="bar-group"><div class="bar income" style="height:${Math.max(2,w.inc/maxVal*100)}%"></div><div class="bar expense" style="height:${Math.max(2,w.exp/maxVal*100)}%"></div></div>`).join(""):'<div class="empty-chart">Add transactions to see your cash flow.</div>';
}
function renderTransactions(){
 const q=$("searchTransactions").value.toLowerCase(),type=$("typeFilter").value,month=$("monthFilter").value;
 const months=[...new Set(state.transactions.map(t=>monthKey(t.date)))].sort().reverse();
 $("monthFilter").innerHTML='<option value="all">All months</option>'+months.map(m=>`<option value="${m}">${new Date(m+"-01T00:00:00").toLocaleDateString("en-MY",{month:"long",year:"numeric"})}</option>`).join("");
 $("monthFilter").value=months.includes(month)?month:"all";
 const list=[...state.transactions].filter(t=>(type==="all"||t.type===type)&&( $("monthFilter").value==="all"||monthKey(t.date)===$("monthFilter").value)&&[t.merchant,t.location,t.category,t.notes,t.payment].join(" ").toLowerCase().includes(q)).sort((a,b)=>b.date.localeCompare(a.date));
 $("allRows").innerHTML=list.length?list.map(t=>rowHTML(t,true)).join(""):'<tr><td colspan="7" class="table-empty">No matching transactions found.</td></tr>';
}
$("searchTransactions").addEventListener("input",renderTransactions);$("typeFilter").addEventListener("change",renderTransactions);$("monthFilter").addEventListener("change",renderTransactions);
window.editTransaction=id=>{const t=state.transactions.find(x=>x.id===id);if(t)openTransaction(t.type,t)};
window.deleteTransaction=id=>{if(confirm("Delete this transaction?")){state.transactions=state.transactions.filter(t=>t.id!==id);save();renderAll();toast("Transaction deleted")}};
function renderAccounts(){
 $("accountCards").innerHTML=state.accounts.map(a=>`<div class="account-card"><div class="account-card-head"><span>${esc(a.type)}</span><span>◈</span></div><h3>${esc(a.name)}</h3><strong>${money(accountBalance(a))}</strong><p>${a.transactions||"Account balance"}</p></div>`).join("")||'<div class="empty-state">No accounts yet.</div>';
 $("accountList").innerHTML=state.accounts.map(a=>`<div class="account-row"><div><b>${esc(a.name)}</b><small>${esc(a.type)} · Payment: ${esc(a.payments.join(", "))}</small></div><div><b>${money(accountBalance(a))}</b> <button class="delete-btn" onclick="removeAccount('${a.id}')" title="Remove account">×</button></div></div>`).join("")||'<div class="empty-state">Add your first account.</div>';
}
window.removeAccount=id=>{if(state.transactions.some(t=>t.accountId===id)){toast("This account has transactions. Keep it to preserve your records.");return}if(confirm("Remove this account?")){state.accounts=state.accounts.filter(a=>a.id!==id);save();renderAll()}};
function renderBudget(){
 const m=currentMonth(),spent=totalExpense(m),limits=Object.entries(state.budgets),totalLimit=limits.reduce((s,[,v])=>s+v,0);
 $("budgetOverview").innerHTML=`<article class="summary-card"><div class="card-top"><span>Total monthly budget</span><span class="metric-icon savings-icon">◎</span></div><h2>${money(totalLimit)}</h2><p class="muted">Across ${limits.length} categories</p></article><article class="summary-card"><div class="card-top"><span>Total expenses this month</span><span class="metric-icon expense-icon">↘</span></div><h2>${money(spent)}</h2><p class="muted">${totalLimit?money(Math.max(0,totalLimit-spent))+" remaining overall":"Set a budget to track progress"}</p></article>`;
 $("budgetList").innerHTML=limits.length?limits.map(([c,limit])=>{const used=state.transactions.filter(t=>t.type==="expense"&&t.category===c&&monthKey(t.date)===m).reduce((s,t)=>s+t.amount,0),pct=used/limit*100;return `<div class="budget-row"><div class="budget-row-head"><b>${esc(c)}</b><span>${money(used)} / ${money(limit)}</span></div><div class="progress-track"><div class="progress-fill" style="width:${Math.min(100,pct)}%;background:${pct>100?"#d47a65":"#75a782"}"></div></div><small>${pct>100?"Over budget by "+money(used-limit):money(limit-used)+" remaining"} · ${Math.round(pct)}% used</small></div>`}).join(""):'<div class="empty-state">No budgets set yet. Add a category budget to get started.</div>';
}
function renderReports(){
 const m=currentMonth(),inc=totalIncome(m),exp=totalExpense(m);$("reportIncome").textContent=money(inc);$("reportExpense").textContent=money(exp);
 const cats={};state.transactions.filter(t=>t.type==="expense"&&monthKey(t.date)===m).forEach(t=>cats[t.category]=(cats[t.category]||0)+t.amount);
 const entries=Object.entries(cats).sort((a,b)=>b[1]-a[1]);$("topCategory").textContent=entries[0]?.[0]||"—";
 $("reportCategories").innerHTML=entries.length?entries.map(([c,v])=>`<div class="report-row"><span>${esc(c)}</span><b>${money(v)}</b></div>`).join(""):'<div class="empty-state">No expense data for this month.</div>';
 $("reportAccounts").innerHTML=state.accounts.map(a=>`<div class="report-row"><span>${esc(a.name)}</span><b>${money(accountBalance(a))}</b></div>`).join("")||'<div class="empty-state">No accounts available.</div>';
}
function renderAll(){renderDashboard();renderTransactions();renderAccounts();renderBudget();renderReports()}
$("exportCsv").onclick=()=>{
 const headers=["Type","Date","Amount (RM)","Category","Merchant / Source","Location","Account","Payment Method","Notes"];
 const rows=state.transactions.map(t=>[t.type,t.date,t.amount,t.category,t.merchant,t.location,state.accounts.find(a=>a.id===t.accountId)?.name||"",t.payment,t.notes]);
 const csv=[headers,...rows].map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\n");
 downloadFile("money-tracker-transactions.csv",csv,"text/csv");toast("CSV exported");
};
function downloadFile(name,content,type){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}
$("backupData").onclick=()=>downloadFile("money-tracker-backup.json",JSON.stringify(state,null,2),"application/json");
$("importData").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(!Array.isArray(d.accounts)||!Array.isArray(d.transactions))throw Error();state=d;save();renderAll();toast("Backup imported")}catch(err){toast("Invalid backup file")}e.target.value=""};
$("clearData").onclick=()=>{if(confirm("This permanently deletes all Money Tracker data saved in this browser. Continue?")){localStorage.removeItem(STORE_KEY);state=loadState();save();renderAll();toast("All data cleared")}};
renderAll();
