/* Money Tracker V2 — Supabase cloud sync */
const DEFAULT_CATEGORIES = {
  expense: ["Food & Beverage","Transportation","Shopping","Education","Entertainment","Health","Accommodation","Personal Care","Sports","Bills","Others"],
  income: ["Salary","Allowance","Scholarship","Part-time Job","Freelance","Gift","Investment","Others"]
};
const STORE_KEY = "moneyTracker_v2_cache";
let state = {accounts:[],transactions:[],categories:structuredClone(DEFAULT_CATEGORIES),budgets:{}};
let currentUser = null, supabaseClient = null, currentType = "expense", authMode = "login";
let realtimeChannel = null, refreshTimer = null, isApplyingRemote = false;
let dashboardAccountFilter = localStorage.getItem("moneyTracker_dashboardAccount") || "all";
const $ = id => document.getElementById(id);
const money = n => "RM " + Number(n||0).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2});
const todayISO = () => new Date().toISOString().slice(0,10);
const monthKey = d => (d||"").slice(0,7);
const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function loadCache(){try{const c=JSON.parse(localStorage.getItem(STORE_KEY));if(c)return {...state,...c}}catch(e){}return state}
function cache(){localStorage.setItem(STORE_KEY,JSON.stringify(state))}
function currentMonth(){return todayISO().slice(0,7)}
function fmtDate(d){return d?new Date(d+"T00:00:00").toLocaleDateString("en-MY",{day:"2-digit",month:"short",year:"numeric"}):"—"}
function totalIncome(month=null){return state.transactions.filter(t=>t.type==="income"&&(!month||monthKey(t.date)===month)).reduce((a,t)=>a+t.amount,0)}
function totalExpense(month=null){return state.transactions.filter(t=>t.type==="expense"&&(!month||monthKey(t.date)===month)).reduce((a,t)=>a+t.amount,0)}
function accountBalance(a){return Number(a.opening||0)+state.transactions.reduce((sum,t)=>{
 if(t.type==="transfer")return sum+(t.accountId===a.id?-t.amount:t.toAccountId===a.id?t.amount:0);
 if(t.accountId!==a.id)return sum;
 return sum+(t.type==="income"?t.amount:-t.amount);
},0)}
function totalBalance(){return state.accounts.reduce((sum,a)=>sum+accountBalance(a),0)}
function showAuth(show){$("authScreen").classList.toggle("hidden",!show);$("logoutBtn").classList.toggle("hidden",show)}
function setAuthMode(mode){
 authMode=mode;$("authTitle").textContent=mode==="login"?"Welcome back":"Create your account";
 $("authSubtitle").textContent=mode==="login"?"Log in to access your personal finance dashboard.":"Create an account to sync your finances across devices.";
 $("authSubmit").textContent=mode==="login"?"Log in":"Create account";
 $("authSwitchText").innerHTML=mode==="login"?'New to Money Tracker? <button type="button" id="authSwitch">Create an account</button>':'Already have an account? <button type="button" id="authSwitch">Log in</button>';
 $("confirmPasswordWrap").classList.toggle("hidden",mode==="login");$("authMessage").textContent="";
 $("authSwitch").onclick=()=>setAuthMode(authMode==="login"?"signup":"login");
}
async function init(){
 const url=window.MONEY_TRACKER_SUPABASE_URL,key=window.MONEY_TRACKER_SUPABASE_ANON_KEY;
 if(!window.supabase||!url||!key||url.includes("PASTE_")||key.includes("PASTE_")){
  $("authMessage").textContent="Set your Supabase Project URL and anon/publishable key in config.js first.";
  showAuth(true);setAuthMode("login");return;
 }
 supabaseClient=window.supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
 $("authSwitch").onclick=()=>setAuthMode("signup");
 $("authForm").onsubmit=handleAuth;
 $("logoutBtn").onclick=logout;
 const {data:{session},error}=await supabaseClient.auth.getSession();
 if(error){$("authMessage").textContent=error.message;showAuth(true);return}
 if(session) await enterApp(session.user); else {setAuthMode("login");showAuth(true)}
 supabaseClient.auth.onAuthStateChange(async(event,session)=>{
  if(event==="SIGNED_OUT"){currentUser=null;state={accounts:[],transactions:[],categories:structuredClone(DEFAULT_CATEGORIES),budgets:{}};showAuth(true)}
  if(event==="SIGNED_IN"&&session?.user&&!currentUser){await enterApp(session.user)}
 });
}
async function handleAuth(e){
 e.preventDefault();$("authSubmit").disabled=true;$("authMessage").textContent="Please wait...";
 const email=$("authEmail").value.trim(),password=$("authPassword").value;
 try{
  if(authMode==="signup"){
   if(password!==$("confirmPassword").value)throw Error("Passwords do not match.");
   const {data,error}=await supabaseClient.auth.signUp({email,password});
   if(error)throw error;
   if(data.session){await enterApp(data.user)}else{$("authMessage").textContent="Account created. Check your email to confirm, then log in."}
  }else{
   const {data,error}=await supabaseClient.auth.signInWithPassword({email,password});
   if(error)throw error;await enterApp(data.user);
  }
 }catch(err){$("authMessage").textContent=err.message||"Unable to authenticate."}
 finally{$("authSubmit").disabled=false}
}
async function logout(){if(!confirm("Log out of Money Tracker?"))return;await supabaseClient.auth.signOut();if(realtimeChannel)await supabaseClient.removeChannel(realtimeChannel);realtimeChannel=null;currentUser=null;showAuth(true);setAuthMode("login")}
async function enterApp(user){
 currentUser=user;$("userAvatar").textContent=(user.email||"MT").slice(0,2).toUpperCase();
 showAuth(false);$("todayLabel").textContent=new Date().toLocaleDateString("en-MY",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
 try{await loadCloudData();renderAll();subscribeRealtime();}catch(err){toast("Could not load cloud data: "+err.message)}
}
function toDb(table,rows){return rows.map(r=>({...r,user_id:currentUser.id}))}
async function loadCloudData(){
 const [a,t,b,c]=await Promise.all([
  supabaseClient.from("mt_accounts").select("*").order("created_at"),
  supabaseClient.from("mt_transactions").select("*").order("date",{ascending:false}),
  supabaseClient.from("mt_budgets").select("*"),
  supabaseClient.from("mt_categories").select("*")
 ]);
 for(const r of [a,t,b,c])if(r.error)throw r.error;
 state.accounts=a.data.map(x=>({id:x.id,name:x.name,type:x.type,opening:Number(x.opening),payments:x.payments||[]}));
 state.transactions=t.data.map(x=>({id:x.id,type:x.type,amount:Number(x.amount),date:x.date,category:x.category,merchant:x.merchant,location:x.location,accountId:x.account_id,toAccountId:x.to_account_id||"",payment:x.payment,notes:x.notes}));
 state.budgets={};b.data.forEach(x=>state.budgets[x.category]=Number(x.amount));
 state.categories=structuredClone(DEFAULT_CATEGORIES);
 c.data.forEach(x=>{if(!state.categories[x.type].includes(x.name))state.categories[x.type].push(x.name)});
 cache();
}
function subscribeRealtime(){
 if(realtimeChannel)supabaseClient.removeChannel(realtimeChannel);
 realtimeChannel=supabaseClient.channel("money-tracker-"+currentUser.id)
  .on("postgres_changes",{event:"*",schema:"public",table:"mt_accounts",filter:"user_id=eq."+currentUser.id},scheduleRemoteRefresh)
  .on("postgres_changes",{event:"*",schema:"public",table:"mt_transactions",filter:"user_id=eq."+currentUser.id},scheduleRemoteRefresh)
  .on("postgres_changes",{event:"*",schema:"public",table:"mt_budgets",filter:"user_id=eq."+currentUser.id},scheduleRemoteRefresh)
  .on("postgres_changes",{event:"*",schema:"public",table:"mt_categories",filter:"user_id=eq."+currentUser.id},scheduleRemoteRefresh)
  .subscribe();
}
function scheduleRemoteRefresh(){
 clearTimeout(refreshTimer);refreshTimer=setTimeout(async()=>{try{await loadCloudData();renderAll();}catch(e){console.error(e)}},500);
}
async function syncTable(table,rows,mapper,deleteStale=false){
 const remote=await supabaseClient.from(table).select("id");
 if(remote.error)throw remote.error;
 const localIds=rows.map(x=>String(x.id)),remoteIds=remote.data.map(x=>String(x.id));
 if(rows.length){const up=await supabaseClient.from(table).upsert(toDb(table,rows.map(mapper)),{onConflict:"user_id,id"});if(up.error)throw up.error}
 if(deleteStale){
  const stale=remoteIds.filter(id=>!localIds.includes(id));
  if(stale.length){const del=await supabaseClient.from(table).delete().eq("user_id",currentUser.id).in("id",stale);if(del.error)throw del.error}
 }
}
let saveTimer=null;
function save(){
 cache();
 if(!currentUser||isApplyingRemote)return;
 clearTimeout(saveTimer);
 saveTimer=setTimeout(async()=>{
  try{
   const budgetRows=Object.entries(state.budgets).map(([category,amount])=>({id:"budget_"+category,category,amount}));
   const categoryRows=[];
   for(const type of ["expense","income"])for(const name of state.categories[type])if(!DEFAULT_CATEGORIES[type].includes(name))categoryRows.push({id:type+"_"+name,type,name});
   // Upsert parent accounts before transactions to satisfy the account foreign key.
   await syncTable("mt_accounts",state.accounts,a=>({id:a.id,name:a.name,type:a.type,opening:a.opening,payments:a.payments||[]}));
   await syncTable("mt_transactions",state.transactions,t=>({id:t.id,type:t.type,amount:t.amount,date:t.date,category:t.category,merchant:t.merchant,location:t.location||"",account_id:t.accountId,to_account_id:t.toAccountId||null,payment:t.payment,notes:t.notes||""}));
   await syncTable("mt_budgets",budgetRows,b=>b);
   await syncTable("mt_categories",categoryRows,c=>c);
   // Delete child transactions before parent accounts to respect the foreign key.
   await syncTable("mt_transactions",state.transactions,t=>({id:t.id,type:t.type,amount:t.amount,date:t.date,category:t.category,merchant:t.merchant,location:t.location||"",account_id:t.accountId,to_account_id:t.toAccountId||null,payment:t.payment,notes:t.notes||""}),true);
   await syncTable("mt_budgets",budgetRows,b=>b,true);
   await syncTable("mt_categories",categoryRows,c=>c,true);
   await syncTable("mt_accounts",state.accounts,a=>({id:a.id,name:a.name,type:a.type,opening:a.opening,payments:a.payments||[]}),true);
  }catch(err){console.error(err);toast("Sync issue: "+(err.message||"Please retry"))}
 },350);
}
function go(page){document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+page));document.querySelectorAll(".nav-link[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));$("pageCrumb").textContent=page[0].toUpperCase()+page.slice(1);$("sidebar").classList.remove("open");renderAll()}
document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.page)));
$("mobileMenu").onclick=()=>$("sidebar").classList.toggle("open");
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>closeModal(b.dataset.close));
document.querySelectorAll(".modal-backdrop").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)closeModal(m.id)}));
function openModal(id){$(id).classList.add("show")}function closeModal(id){$(id).classList.remove("show")}
function fillSelects(){
 $("category").innerHTML=(state.categories[currentType]||[]).map(c=>`<option>${esc(c)}</option>`).join("");
 $("account").innerHTML=state.accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
 $("toAccount").innerHTML=state.accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
 updatePayments();$("budgetCategory").innerHTML=state.categories.expense.map(c=>`<option>${esc(c)}</option>`).join("");
}
function updatePayments(){const acc=state.accounts.find(a=>a.id===$("account").value)||state.accounts[0];$("payment").innerHTML=(acc?.payments?.length?acc.payments:["Other"]).map(p=>`<option>${esc(p)}</option>`).join("")}
$("account").addEventListener("change",updatePayments);
function setType(type){
 currentType=type;$("transactionType").value=type;
 document.querySelectorAll(".type-option").forEach(b=>b.classList.toggle("selected",b.dataset.type===type));
 fillSelects();const transfer=type==="transfer";
 $("categoryField").hidden=transfer;$("category").required=!transfer;
 $("toAccountField").hidden=!transfer;$("toAccount").required=transfer;
 $("paymentField").hidden=transfer;$("payment").required=!transfer;
 $("accountFieldLabel").textContent=transfer?"From account":"Account";
 $("modalTitle").textContent=type==="expense"?"Add expense":type==="income"?"Add income":"Transfer between accounts";
}
document.querySelectorAll(".type-option").forEach(b=>b.onclick=()=>setType(b.dataset.type));
function openTransaction(type="expense",tx=null){
 setType(type);fillSelects();$("transactionForm").reset();$("date").value=todayISO();$("editId").value="";
 if(tx){
  $("editId").value=tx.id;$("amount").value=tx.amount;$("date").value=tx.date;
  $("merchant").value=tx.merchant;$("location").value=tx.location||"";
  $("account").value=tx.accountId;updatePayments();$("payment").value=tx.payment||"";
  $("toAccount").value=tx.toAccountId||"";$("category").value=tx.category||"";
  $("notes").value=tx.notes||"";
 }
 setType(type);
 if(tx){$("account").value=tx.accountId;updatePayments();$("payment").value=tx.payment||"";if(tx.toAccountId)$("toAccount").value=tx.toAccountId;if(tx.category)$("category").value=tx.category}
 openModal("transactionModal");
}
$("quickAdd").onclick=()=>openTransaction();$("transactionAdd").onclick=()=>openTransaction();
$("transactionForm").onsubmit=async e=>{
 e.preventDefault();const id=$("editId").value,sourceId=$("account").value,destinationId=$("toAccount").value;
 if(!sourceId){toast("Please add an account first.");return}
 if(currentType==="transfer"&&(!destinationId||sourceId===destinationId)){toast("Choose two different accounts for a transfer.");return}
 const tx={id:id||("t"+crypto.randomUUID()),type:currentType,amount:Number($("amount").value),date:$("date").value,
 category:currentType==="transfer"?"Own account transfer":$("category").value,
 merchant:currentType==="transfer"?($("merchant").value.trim()||"Account transfer"):$("merchant").value.trim(),
 location:$("location").value.trim(),accountId:sourceId,toAccountId:currentType==="transfer"?destinationId:"",
 payment:currentType==="transfer"?"Internal transfer":$("payment").value,notes:$("notes").value.trim()};
 if(id){const i=state.transactions.findIndex(t=>t.id===id);if(i>=0)state.transactions[i]=tx}else state.transactions.push(tx);
 save();closeModal("transactionModal");renderAll();toast(currentType==="transfer"?"Transfer recorded — not counted as income or expense":"Saved — syncing to your account");
};
$("addAccountBtn").onclick=()=>{
 $("accountForm").reset();$("editAccountId").value="";$("openingBalance").value=0;
 $("accountModal").querySelector(".modal-heading h2").textContent="Add account";
 $("accountBalanceLabel").firstChild.textContent="Opening balance (RM)";
 $("accountBalanceHint").textContent="For a new account, enter the balance you currently have in it.";
 $("saveAccountBtn").textContent="Save account";
 openModal("accountModal");
};
window.editAccount=id=>{
 const a=state.accounts.find(x=>x.id===id);if(!a)return;
 $("accountForm").reset();$("editAccountId").value=a.id;
 $("accountName").value=a.name;$("accountType").value=a.type;
 // Display the live balance. On save, translate it back into opening balance
 // so existing income/expense transactions remain intact.
 $("openingBalance").value=accountBalance(a).toFixed(2);
 $("newPayment").value=(a.payments||[]).join(", ");
 $("accountModal").querySelector(".modal-heading h2").textContent="Edit account";
 $("accountBalanceLabel").firstChild.textContent="Current balance (RM)";
 $("accountBalanceHint").textContent="Change this value to correct the account's current balance. Existing transactions will be kept.";
 $("saveAccountBtn").textContent="Save changes";
 openModal("accountModal");
};
$("accountForm").onsubmit=e=>{
 e.preventDefault();
 const editId=$("editAccountId").value,name=$("accountName").value.trim(),type=$("accountType").value;
 const desiredBalance=Number($("openingBalance").value),paymentText=$("newPayment").value.trim();
 const payments=paymentText?paymentText.split(",").map(x=>x.trim()).filter(Boolean):[name];
 if(editId){
  const a=state.accounts.find(x=>x.id===editId);if(!a)return;
  const net=state.transactions.filter(t=>t.accountId===editId).reduce((sum,t)=>sum+(t.type==="income"?t.amount:-t.amount),0);
  a.name=name;a.type=type;a.opening=desiredBalance-net;a.payments=payments.length?payments:[name];
  toast("Account updated — syncing");
 }else{
  const id="a"+crypto.randomUUID();
  state.accounts.push({id,name,type,opening:desiredBalance,payments:payments.length?payments:[name]});
  toast("Account added — syncing");
 }
 save();closeModal("accountModal");renderAll();
};
$("addBudgetBtn").onclick=()=>{fillSelects();openModal("budgetModal")};
$("budgetForm").onsubmit=e=>{e.preventDefault();state.budgets[$("budgetCategory").value]=Number($("budgetAmount").value);save();closeModal("budgetModal");renderAll();toast("Budget saved — syncing")};
function rowHTML(t,withDelete=false){
 const a=state.accounts.find(x=>x.id===t.accountId),transfer=t.type==="transfer",to=state.accounts.find(x=>x.id===t.toAccountId);
 const symbol=transfer?"⇄":t.type==="income"?"↗":"↘";
 const accountLabel=transfer?`${esc(a?.name||"Unknown")} → ${esc(to?.name||"Unknown")}`:esc(a?.name||"Unknown account");
 const amountClass=transfer?"amount-transfer":t.type==="income"?"amount-income":"amount-expense";
 const amountPrefix=transfer?"⇄ ":t.type==="income"?"+":"−";
 return `<tr><td><div class="transaction-name"><span class="transaction-symbol ${t.type}">${symbol}</span><span>${esc(t.merchant)}<small style="display:block;color:#a3ada6;font-weight:400;margin-top:3px">${esc(t.notes||t.payment)}</small></span></div></td><td>${fmtDate(t.date)}</td>${withDelete?`<td>${esc(t.location||"—")}</td>`:""}<td>${accountLabel}<small style="display:block;color:#a3ada6;margin-top:3px">${esc(t.payment)}</small></td><td>${transfer?"Transfer":esc(t.category)}</td><td class="right ${amountClass}">${amountPrefix}${money(t.amount)}</td>${withDelete?`<td><button class="delete-btn" title="Edit" onclick="editTransaction('${t.id}')">✎</button> <button class="delete-btn" title="Delete" onclick="deleteTransaction('${t.id}')">×</button></td>`:""}</tr>`;
}
function localTodayISO(){
 const d=new Date(),y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,"0"),day=String(d.getDate()).padStart(2,"0");
 return `${y}-${m}-${day}`;
}
function dashboardTransactions(){
 return state.transactions.filter(t=>dashboardAccountFilter==="all"||t.accountId===dashboardAccountFilter||(t.type==="transfer"&&t.toAccountId===dashboardAccountFilter));
}
function renderDashboard(){
 const account=state.accounts.find(a=>a.id===dashboardAccountFilter);
 if(dashboardAccountFilter!=="all"&&!account)dashboardAccountFilter="all";
 const selector=$("dashboardAccountFilter");
 if(selector){
  selector.innerHTML='<option value="all">All accounts</option>'+state.accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
  selector.value=dashboardAccountFilter;
 }
 const filtered=dashboardTransactions(),today=localTodayISO(),m=currentMonth();
 const todayIncome=filtered.filter(t=>t.type==="income"&&t.date===today).reduce((s,t)=>s+t.amount,0);
 const todayExpense=filtered.filter(t=>t.type==="expense"&&t.date===today).reduce((s,t)=>s+t.amount,0);
 const balance=dashboardAccountFilter==="all"?totalBalance():accountBalance(account);
 $("dashBalance").textContent=money(balance);
 $("dashBalanceLabel").textContent=dashboardAccountFilter==="all"?"Total balance":account.name+" balance";
 $("dashBalanceCaption").textContent=dashboardAccountFilter==="all"?"Across all your accounts":"Selected account";
 $("dashIncome").textContent=money(todayIncome);
 $("dashExpense").textContent=money(todayExpense);
 $("dashSavings").textContent=money(todayIncome-todayExpense);
 const tx=[...filtered].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
 $("recentRows").innerHTML=tx.length?tx.map(t=>rowHTML(t)).join(""):'<tr><td colspan="5" class="table-empty">No transactions for this account yet.</td></tr>';
 const cats={};filtered.filter(t=>t.type==="expense"&&monthKey(t.date)===m).forEach(t=>cats[t.category]=(cats[t.category]||0)+t.amount);
 const entries=Object.entries(cats).sort((a,b)=>b[1]-a[1]),max=entries[0]?.[1]||1;
 $("categoryBreakdown").innerHTML=entries.length?entries.slice(0,6).map(([c,v])=>`<div><div class="category-item-top"><span>${esc(c)}</span><span>${money(v)}</span></div><div class="progress-track"><div class="progress-fill" style="width:${v/max*100}%"></div></div></div>`).join(""):'<div class="empty-state">No expense data for this account this month.</div>';
 const weeks=[0,1,2,3].map(i=>{
  const days=filtered.filter(t=>monthKey(t.date)===m&&Math.min(3,Math.floor((Number(t.date.slice(8,10))-1)/7))===i);
  return{inc:days.filter(t=>t.type==="income").reduce((s,t)=>s+t.amount,0),exp:days.filter(t=>t.type==="expense").reduce((s,t)=>s+t.amount,0)};
 });
 const maxVal=Math.max(1,...weeks.flatMap(w=>[w.inc,w.exp]));
$("cashFlowChart").innerHTML=filtered.some(t=>monthKey(t.date)===m)?weeks.map(w=>`<div class="bar-group"><div class="bar income" style="height:${Math.max(2,w.inc/maxVal*100)}%"></div><div class="bar expense" style="height:${Math.max(2,w.exp/maxVal*100)}%"></div></div>`).join(""):"<div class=\"empty-chart\">Add transactions to see this account's cash flow.</div>";
}

function renderTransactions(){
 const q=$("searchTransactions").value.toLowerCase(),type=$("typeFilter").value,month=$("monthFilter").value,months=[...new Set(state.transactions.map(t=>monthKey(t.date)))].sort().reverse();
 $("monthFilter").innerHTML='<option value="all">All months</option>'+months.map(m=>`<option value="${m}">${new Date(m+"-01T00:00:00").toLocaleDateString("en-MY",{month:"long",year:"numeric"})}</option>`).join("");$("monthFilter").value=months.includes(month)?month:"all";
 const list=[...state.transactions].filter(t=>(type==="all"||t.type===type)&&($("monthFilter").value==="all"||monthKey(t.date)===$("monthFilter").value)&&[t.merchant,t.location,t.category,t.notes,t.payment].join(" ").toLowerCase().includes(q)).sort((a,b)=>b.date.localeCompare(a.date));
 $("allRows").innerHTML=list.length?list.map(t=>rowHTML(t,true)).join(""):'<tr><td colspan="7" class="table-empty">No matching transactions found.</td></tr>';
}
$("searchTransactions").addEventListener("input",renderTransactions);$("typeFilter").addEventListener("change",renderTransactions);$("monthFilter").addEventListener("change",renderTransactions);
window.editTransaction=id=>{const t=state.transactions.find(x=>x.id===id);if(t)openTransaction(t.type,t)};
window.deleteTransaction=id=>{if(confirm("Delete this transaction?")){state.transactions=state.transactions.filter(t=>t.id!==id);save();renderAll();toast("Deleted — syncing")}};
function renderAccounts(){
 $("accountCards").innerHTML=state.accounts.map(a=>`<div class="account-card"><div class="account-card-head"><span>${esc(a.type)}</span><span>◈</span></div><h3>${esc(a.name)}</h3><strong>${money(accountBalance(a))}</strong><p>Account balance</p></div>`).join("")||'<div class="empty-state">No accounts yet.</div>';
 $("accountList").innerHTML=state.accounts.map(a=>`<div class="account-row"><div><b>${esc(a.name)}</b><small>${esc(a.type)} · Payment: ${esc((a.payments||[]).join(", "))}</small></div><div><b>${money(accountBalance(a))}</b> <button class="delete-btn" onclick="editAccount('${a.id}')" title="Edit account and balance">✎</button> <button class="delete-btn" onclick="removeAccount('${a.id}')" title="Remove account">×</button></div></div>`).join("")||'<div class="empty-state">Add your first account.</div>';
}
window.removeAccount=id=>{if(state.transactions.some(t=>t.accountId===id)){toast("This account has transactions. Keep it to preserve records.");return}if(confirm("Remove this account?")){state.accounts=state.accounts.filter(a=>a.id!==id);save();renderAll()}};
function renderBudget(){
 const m=currentMonth(),spent=totalExpense(m),limits=Object.entries(state.budgets),totalLimit=limits.reduce((s,[,v])=>s+v,0);
 $("budgetOverview").innerHTML=`<article class="summary-card"><div class="card-top"><span>Total monthly budget</span><span class="metric-icon savings-icon">◎</span></div><h2>${money(totalLimit)}</h2><p class="muted">Across ${limits.length} categories</p></article><article class="summary-card"><div class="card-top"><span>Total expenses this month</span><span class="metric-icon expense-icon">↘</span></div><h2>${money(spent)}</h2><p class="muted">${totalLimit?money(Math.max(0,totalLimit-spent))+" remaining overall":"Set a budget to track progress"}</p></article>`;
 $("budgetList").innerHTML=limits.length?limits.map(([c,limit])=>{const used=state.transactions.filter(t=>t.type==="expense"&&t.category===c&&monthKey(t.date)===m).reduce((s,t)=>s+t.amount,0),pct=used/limit*100;return `<div class="budget-row"><div class="budget-row-head"><b>${esc(c)}</b><span>${money(used)} / ${money(limit)}</span></div><div class="progress-track"><div class="progress-fill" style="width:${Math.min(100,pct)}%;background:${pct>100?"#d47a65":"#75a782"}"></div></div><small>${pct>100?"Over budget by "+money(used-limit):money(limit-used)+" remaining"} · ${Math.round(pct)}% used</small></div>`}).join(""):'<div class="empty-state">No budgets set yet.</div>';
}
function renderReports(){
 const m=currentMonth(),inc=totalIncome(m),exp=totalExpense(m);$("reportIncome").textContent=money(inc);$("reportExpense").textContent=money(exp);
 const cats={};state.transactions.filter(t=>t.type==="expense"&&monthKey(t.date)===m).forEach(t=>cats[t.category]=(cats[t.category]||0)+t.amount);const entries=Object.entries(cats).sort((a,b)=>b[1]-a[1]);$("topCategory").textContent=entries[0]?.[0]||"—";
 $("reportCategories").innerHTML=entries.length?entries.map(([c,v])=>`<div class="report-row"><span>${esc(c)}</span><b>${money(v)}</b></div>`).join(""):'<div class="empty-state">No expense data for this month.</div>';
 $("reportAccounts").innerHTML=state.accounts.map(a=>`<div class="report-row"><span>${esc(a.name)}</span><b>${money(accountBalance(a))}</b></div>`).join("")||'<div class="empty-state">No accounts available.</div>';
}
$("dashboardAccountFilter").addEventListener("change",e=>{
 dashboardAccountFilter=e.target.value;
 localStorage.setItem("moneyTracker_dashboardAccount",dashboardAccountFilter);
 renderDashboard();
});
function renderAll(){renderDashboard();renderTransactions();renderAccounts();renderBudget();renderReports()}
$("exportCsv").onclick=()=>{const headers=["Type","Date","Amount (RM)","Category","Merchant / Source","Location","Account","Payment Method","Notes"],rows=state.transactions.map(t=>[t.type,t.date,t.amount,t.category,t.merchant,t.location,state.accounts.find(a=>a.id===t.accountId)?.name||"",t.payment,t.notes]);const csv=[headers,...rows].map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\n");downloadFile("money-tracker-transactions.csv",csv,"text/csv");toast("CSV exported")};
function downloadFile(name,content,type){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}
$("backupData").onclick=()=>downloadFile("money-tracker-backup.json",JSON.stringify(state,null,2),"application/json");
$("importData").onchange=async e=>{toast("Import is not enabled in cloud mode yet. Use the backup for safekeeping.");e.target.value=""};
$("clearData").onclick=()=>{if(confirm("Delete all your cloud records permanently? This affects every device signed into this account.")){state={accounts:[],transactions:[],categories:structuredClone(DEFAULT_CATEGORIES),budgets:{}};save();renderAll();toast("Cloud data deletion queued")}};
$("todayLabel").textContent=new Date().toLocaleDateString("en-MY",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
setAuthMode("login");init();
