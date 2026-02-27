// app.js
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const money=n=>`$${Math.round(n).toLocaleString("es-AR")}`;
const uid=()=>Math.random().toString(36).slice(2,8).toUpperCase()+Math.random().toString(36).slice(2,4).toUpperCase();
const now=()=>new Date().toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"});
const toast=(title,icon="success")=>Swal.fire({toast:true,position:"top",showConfirmButton:false,timer:1600,timerProgressBar:true,icon,title,background:"#0a0a0a",color:"#e4e4e7"});
const confirmSwal=(title,text)=>Swal.fire({title,text,icon:"question",showCancelButton:true,confirmButtonText:"OK",cancelButtonText:"Cancelar",background:"#0a0a0a",color:"#e4e4e7",confirmButtonColor:"#27272a",cancelButtonColor:"#18181b"});

const links=[
  {k:"abm",t:"ABM",s:"Productos/Combos",i:"bi-sliders"},
  {k:"menu",t:"Menú",s:"Menú del día",i:"bi-card-list"},
  {k:"student",t:"Alumno",s:"Pedido",i:"bi-phone"},
  {k:"orders",t:"Pedidos",s:"Gestión",i:"bi-kanban"},
  {k:"cash",t:"Caja",s:"Efectivo",i:"bi-cash-coin"},
  {k:"kitchen",t:"Cocina",s:"Totales",i:"bi-egg-fried"},
  {k:"assembly",t:"Armado",s:"Entrega",i:"bi-box-seam"},
  {k:"summary",t:"Cierre",s:"Resumen",i:"bi-clipboard-data"}
];

const store={
  active:"abm",
  abm:[],
  menu:[],
  cart:[],
  orders:[],
  kitchen:{}
};

const seed=()=>{
  store.abm=[
    {id:"P1",type:"product",name:"Milanesa",price:1800,unit:"unidad",category:"Plato",components:[{name:"Milanesa",qty:1,u:"u"}],active:true},
    {id:"P2",type:"product",name:"Papas fritas",price:1200,unit:"porción",category:"Guarnición",components:[{name:"Papas fritas",qty:1,u:"porción"}],active:true},
    {id:"P3",type:"product",name:"Empanada",price:700,unit:"unidad",category:"Snack",components:[{name:"Empanada",qty:1,u:"u"}],active:true},
    {id:"P4",type:"product",name:"Pizza",price:2200,unit:"porción",category:"Plato",components:[{name:"Pizza",qty:1,u:"porción"}],active:true},
    {id:"P5",type:"product",name:"Ensalada",price:1500,unit:"porción",category:"Plato",components:[{name:"Ensalada",qty:1,u:"porción"}],active:true},
    {id:"C1",type:"combo",name:"Mila + Papas",price:2700,unit:"combo",category:"Combo",components:[{name:"Milanesa",qty:2,u:"u"},{name:"Papas fritas",qty:1,u:"porción"}],active:true},
    {id:"C2",type:"combo",name:"Pizza + Empanada",price:2700,unit:"combo",category:"Combo",components:[{name:"Pizza",qty:1,u:"porción"},{name:"Empanada",qty:1,u:"u"}],active:true}
  ];
  store.menu=["P1","P2","P3","P4","P5","C1","C2"];
  store.cart=[];
  store.orders=[
    mkOrder([{id:"C1",qty:1},{id:"P3",qty:2}],{pay:"mp",paid:true,accepted:true}),
    mkOrder([{id:"P4",qty:1},{id:"P3",qty:1}],{pay:"cash",paid:false,accepted:true}),
    mkOrder([{id:"P1",qty:1},{id:"P2",qty:1}],{pay:"mp",paid:true,accepted:false})
  ];
  store.orders[2].rejected={at:now(),reason:"Sin stock de papas",refund:true,note:"Rehacé el pedido sin Papas fritas"};
  store.kitchen={};
};

const mkOrder=(items,{pay="cash",paid=false,accepted=null}={})=>{
  const id=uid();
  const o={
    id,
    ticket:id,
    at:now(),
    pay,
    paid,
    accepted,
    status:"created",
    items:items.map(x=>({...x})),
    history:[{t:now(),s:"Creado"}],
    rejected:null,
    done:false
  };
  if(accepted===true){o.status="accepted";o.history.push({t:now(),s:"Aceptado"})}
  if(accepted===false){o.status="rejected";o.history.push({t:now(),s:"Rechazado"})}
  if(paid){o.history.push({t:now(),s:"Pagado"})}
  return o;
};

const getItemById=id=>store.abm.find(x=>x.id===id);
const menuItems=()=>store.menu.map(getItemById).filter(Boolean);
const orderTotal=o=>o.items.reduce((sum,it)=>sum+(getItemById(it.id)?.price||0)*it.qty,0);
const orderLabel=o=>{
  const a=o.accepted===true?"Aceptado":o.accepted===false?"Rechazado":"Pendiente";
  const p=o.paid?"Pagado":"No pagado";
  const pay=o.pay==="mp"?"MP":"Efectivo";
  const d=o.done?"Finalizado":"—";
  return `${a} · ${p} · ${pay} · ${d}`;
};
const statusPill=(txt,mode="neutral")=>{
  const m={
    ok:"bg-emerald-500/10 border-emerald-500/20 text-emerald-200",
    warn:"bg-amber-500/10 border-amber-500/20 text-amber-200",
    bad:"bg-rose-500/10 border-rose-500/20 text-rose-200",
    neutral:"bg-white/5 border-white/10 text-zinc-200"
  }[mode]||m.neutral;
  return `<span class="text-[11px] px-2 py-0.5 rounded-full border ${m}">${txt}</span>`;
};

const drawer={open:()=>{$("#drawer").classList.remove("hidden");$("#drawerBackdrop").classList.remove("hidden")},close:()=>{$("#drawer").classList.add("hidden");$("#drawerBackdrop").classList.add("hidden")}};

const setActive=k=>{
  store.active=k;
  $$(".view").forEach(v=>v.classList.add("hidden"));
  $(`#view_${k}`)?.classList.remove("hidden");
  $("#pillActive").textContent=k.toUpperCase();
  $("#pillActiveSm").textContent=k.toUpperCase();
  const meta=links.find(x=>x.k===k);
  $("#pageTitle").textContent=meta?`${meta.t}`:"—";
  $("#pageSubtitle").textContent=meta?meta.s:"—";
  render();
};

const navBtn=(x,small=false)=>{
  const active=store.active===x.k;
  const cls=active?"bg-white/10 border-white/20":"bg-white/5 border-white/10 hover:bg-white/10";
  return `<button data-nav="${x.k}" class="w-full h-11 px-3 rounded-2xl border ${cls} flex items-center gap-3 text-left">
    <span class="w-9 h-9 rounded-xl border border-white/10 bg-black/20 inline-flex items-center justify-center"><i class="bi ${x.i}"></i></span>
    <span class="flex-1">
      <span class="block text-sm font-medium leading-none">${x.t}</span>
      <span class="block text-[11px] text-zinc-400 mt-1">${x.s}</span>
    </span>
    <i class="bi bi-chevron-right text-zinc-500"></i>
  </button>`;
};

const bindNav=()=>{
  const html=links.map(x=>navBtn(x)).join("");
  $("#sidebarLinks").innerHTML=html;
  $("#sidebarLinksSm").innerHTML=html;
  $$("[data-nav]").forEach(b=>b.onclick=()=>{setActive(b.dataset.nav);drawer.close()});
};

const kpis=()=>{
  const paid=store.orders.filter(o=>o.paid&&o.accepted===true);
  const total=paid.reduce((s,o)=>s+orderTotal(o),0);
  const mp=paid.filter(o=>o.pay==="mp").reduce((s,o)=>s+orderTotal(o),0);
  const cash=paid.filter(o=>o.pay==="cash").reduce((s,o)=>s+orderTotal(o),0);
  $("#kpiOrders").textContent=String(store.orders.length);
  $("#kpiTotal").textContent=money(total);
  $("#kpiMP").textContent=money(mp);
  $("#kpiCash").textContent=money(cash);
  $("#kpiOrdersSm").textContent=String(store.orders.length);
  $("#kpiTotalSm").textContent=money(total);
  $("#kpiMPSm").textContent=money(mp);
  $("#kpiCashSm").textContent=money(cash);
};

const actions=()=>{
  const map={
    abm:[{id:"btnAddProductTop",icon:"bi-plus-lg",txt:"Producto",on:()=>$("#btnAddProduct").click()},{id:"btnAddComboTop",icon:"bi-plus-square",txt:"Combo",on:()=>$("#btnAddCombo").click()}],
    menu:[{id:"btnAddToMenuTop",icon:"bi-plus-lg",txt:"Agregar",on:()=>$("#btnAddToMenu").click()}],
    student:[{id:"btnCartTop",icon:"bi-cart3",txt:"Carrito",on:()=>$("#btnOpenCart").click()}],
    orders:[],
    cash:[],
    kitchen:[{id:"btnKitchenTop",icon:"bi-arrow-repeat",txt:"Recalcular",on:()=>$("#btnKitchenReset").click()}],
    assembly:[{id:"btnAssemblyTop",icon:"bi-arrow-repeat",txt:"Actualizar",on:()=>$("#btnAssemblyRefresh").click()}],
    summary:[]
  }[store.active]||[];
  $("#pageActions").innerHTML=map.map(a=>`<button id="${a.id}" class="h-10 px-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm inline-flex items-center gap-2"><i class="bi ${a.icon}"></i><span>${a.txt}</span></button>`).join("");
  map.forEach(a=>{$(`#${a.id}`)&&( $(`#${a.id}`).onclick=a.on )});
};

const renderABM=()=>{
  const q=($("#abmSearch").value||"").trim().toLowerCase();
  const list=store.abm.filter(x=>!q||`${x.name} ${x.category} ${x.type}`.toLowerCase().includes(q));
  $("#abmList").innerHTML=list.map(x=>{
    const tag=x.type==="combo"?statusPill("Combo","neutral"):statusPill("Producto","neutral");
    const st=x.active?statusPill("Activo","ok"):statusPill("Inactivo","warn");
    return `<button data-abm="${x.id}" class="w-full text-left rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 p-3">
      <div class="flex items-center justify-between gap-2">
        <div class="font-medium">${x.name}</div>
        <div class="flex items-center gap-1">${tag}${st}</div>
      </div>
      <div class="mt-2 flex items-center justify-between text-[12px] text-zinc-400">
        <span>${x.category} · ${x.unit}</span>
        <span class="font-medium text-zinc-200">${money(x.price)}</span>
      </div>
    </button>`;
  }).join("")||`<div class="text-sm text-zinc-400 p-3">Sin resultados</div>`;
  $$("[data-abm]").forEach(b=>b.onclick=()=>showABMDetail(b.dataset.abm));
};

const showABMDetail=id=>{
  const x=getItemById(id);
  if(!x) return;
  $("#abmDetailHint").textContent=x.id;
  const comp=x.components.map(c=>`<div class="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2">
    <span class="text-sm">${c.name}</span>
    <span class="text-[12px] text-zinc-300">${c.qty}${c.u}</span>
  </div>`).join("");
  const inMenu=store.menu.includes(x.id);
  $("#abmDetail").innerHTML=`
    <div class="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="text-base font-semibold">${x.name}</div>
          <div class="text-[12px] text-zinc-400 mt-1">${x.type==="combo"?"Combo":"Producto"} · ${x.category} · ${x.unit}</div>
        </div>
        <div class="text-right">
          <div class="text-lg font-semibold">${money(x.price)}</div>
          <div class="mt-1">${x.active?statusPill("Activo","ok"):statusPill("Inactivo","warn")}</div>
        </div>
      </div>
      <div class="mt-4">
        <div class="text-[11px] text-zinc-400 mb-2">Despiece (para cocina)</div>
        <div class="space-y-2">${comp||`<div class="text-sm text-zinc-400">—</div>`}</div>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <button data-toggle-active="${x.id}" class="h-10 px-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm inline-flex items-center gap-2">
          <i class="bi ${x.active?"bi-eye-slash":"bi-eye"}"></i><span>${x.active?"Desactivar":"Activar"}</span>
        </button>
        <button data-edit="${x.id}" class="h-10 px-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm inline-flex items-center gap-2">
          <i class="bi bi-pencil"></i><span>Editar</span>
        </button>
        <button data-menu-toggle="${x.id}" class="h-10 px-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm inline-flex items-center gap-2">
          <i class="bi ${inMenu?"bi-dash-lg":"bi-plus-lg"}"></i><span>${inMenu?"Quitar de menú":"Agregar al menú"}</span>
        </button>
        <button data-delete="${x.id}" class="h-10 px-3 rounded-xl border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 text-sm inline-flex items-center gap-2 text-rose-200">
          <i class="bi bi-trash3"></i><span>Eliminar</span>
        </button>
      </div>
    </div>
  `;
  $("[data-toggle-active]")?.addEventListener("click",()=>{x.active=!x.active;toast(x.active?"Activado":"Desactivado");render()});
  $("[data-menu-toggle]")?.addEventListener("click",()=>{toggleMenu(x.id);render();toast(store.menu.includes(x.id)?"Agregado al menú":"Quitado del menú")});
  $("[data-delete]")?.addEventListener("click",async()=>{
    const ok=(await confirmSwal("Eliminar","Se elimina del catálogo y del menú")).isConfirmed;
    if(!ok) return;
    store.abm=store.abm.filter(a=>a.id!==x.id);
    store.menu=store.menu.filter(m=>m!==x.id);
    $("#abmDetail").innerHTML="";
    $("#abmDetailHint").textContent="Seleccioná un ítem";
    toast("Eliminado");
    render();
  });
  $("[data-edit]")?.addEventListener("click",()=>editItem(x.id));
};

const toggleMenu=id=>{
  store.menu=store.menu.includes(id)?store.menu.filter(x=>x!==id):[id,...store.menu];
};

const abmForm=async(type,existing=null)=>{
  const isEdit=!!existing;
  const t=type==="combo"?"Combo":"Producto";
  const cats=[...new Set(store.abm.map(x=>x.category))].filter(Boolean);
  const optCats=cats.map(c=>`<option value="${c}">${c}</option>`).join("");
  const base=existing||{id:(type==="combo"?"C":"P")+Math.random().toString(36).slice(2,4).toUpperCase(),type,name:"",price:0,unit:type==="combo"?"combo":"unidad",category:type==="combo"?"Combo":"Plato",components:[],active:true};
  const html=`
    <div class="text-left">
      <div class="grid gap-3">
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-[11px] text-zinc-400">Nombre</label>
            <input id="f_name" value="${base.name||""}" class="mt-1 w-full h-10 px-3 rounded-xl border border-white/10 bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/20 text-sm"/>
          </div>
          <div>
            <label class="text-[11px] text-zinc-400">Precio</label>
            <input id="f_price" type="number" min="0" value="${Number(base.price||0)}" class="mt-1 w-full h-10 px-3 rounded-xl border border-white/10 bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/20 text-sm"/>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-[11px] text-zinc-400">Categoría</label>
            <input id="f_cat" list="cats" value="${base.category||""}" class="mt-1 w-full h-10 px-3 rounded-xl border border-white/10 bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/20 text-sm"/>
            <datalist id="cats">${optCats}</datalist>
          </div>
          <div>
            <label class="text-[11px] text-zinc-400">Unidad venta</label>
            <select id="f_unit" class="mt-1 w-full h-10 px-3 rounded-xl border border-white/10 bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/20 text-sm">
              ${["unidad","porción",type==="combo"?"combo":null].filter(Boolean).map(u=>`<option value="${u}" ${u===base.unit?"selected":""}>${u}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="rounded-2xl border border-white/10 bg-black/20 p-3">
          <div class="flex items-center justify-between">
            <div class="text-sm font-semibold">Despiece</div>
            <button id="f_addComp" class="h-9 px-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm inline-flex items-center gap-2"><i class="bi bi-plus-lg"></i><span>Agregar</span></button>
          </div>
          <div id="f_compList" class="mt-3 space-y-2"></div>
        </div>
      </div>
    </div>
  `;
  const {isConfirmed}=await Swal.fire({
    title:`${isEdit?"Editar":"Nuevo"} ${t}`,
    html,
    focusConfirm:false,
    showCancelButton:true,
    confirmButtonText:isEdit?"Guardar":"Crear",
    cancelButtonText:"Cancelar",
    background:"#0a0a0a",
    color:"#e4e4e7",
    confirmButtonColor:"#27272a",
    cancelButtonColor:"#18181b",
    didOpen:()=>{
      const comps=[...(base.components||[])].map(c=>({...c}));
      const renderComps=()=>{
        $("#f_compList").innerHTML=comps.map((c,idx)=>`
          <div class="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 p-2">
            <input data-cname="${idx}" value="${c.name||""}" class="h-10 flex-1 px-3 rounded-xl border border-white/10 bg-black/20 focus:outline-none focus:ring-2 focus:ring-white/20 text-sm" placeholder="Item (ej: Milanesa)"/>
            <input data-cqty="${idx}" type="number" min="0" value="${Number(c.qty||0)}" class="h-10 w-24 px-3 rounded-xl border border-white/10 bg-black/20 focus:outline-none focus:ring-2 focus:ring-white/20 text-sm" placeholder="Qty"/>
            <input data-cu="${idx}" value="${c.u||""}" class="h-10 w-24 px-3 rounded-xl border border-white/10 bg-black/20 focus:outline-none focus:ring-2 focus:ring-white/20 text-sm" placeholder="u"/>
            <button data-crm="${idx}" class="h-10 w-10 rounded-xl border border-white/10 bg-black/20 hover:bg-white/10 inline-flex items-center justify-center"><i class="bi bi-x-lg"></i></button>
          </div>
        `).join("")||`<div class="text-sm text-zinc-400">Sin componentes</div>`;
        $$("[data-cname]").forEach(i=>i.oninput=()=>comps[i.dataset.cname].name=i.value.trim());
        $$("[data-cqty]").forEach(i=>i.oninput=()=>comps[i.dataset.cqty].qty=Number(i.value||0));
        $$("[data-cu]").forEach(i=>i.oninput=()=>comps[i.dataset.cu].u=i.value.trim());
        $$("[data-crm]").forEach(b=>b.onclick=()=>{comps.splice(Number(b.dataset.crm),1);renderComps()});
      };
      renderComps();
      $("#f_addComp").onclick=()=>{comps.push({name:"",qty:1,u:base.unit==="unidad"?"u":"porción"});renderComps()};
      Swal.getConfirmButton().onclick=()=>{
        const name=$("#f_name").value.trim();
        const price=Number($("#f_price").value||0);
        const cat=$("#f_cat").value.trim()||"General";
        const unit=$("#f_unit").value;
        const validComps=comps.map(c=>({name:(c.name||"").trim(),qty:Number(c.qty||0),u:(c.u||"").trim()})).filter(c=>c.name&&c.qty>0&&c.u);
        if(!name||price<0){toast("Completá nombre y precio","warning");return}
        if(validComps.length===0){toast("Agregá al menos 1 componente","warning");return}
        Swal.close({isConfirmed:true,value:{...base,name,price,category:cat,unit,components:validComps,type}});
      };
    }
  });
  return isConfirmed?Swal.getResult().value:null;
};

const editItem=async(id)=>{
  const x=getItemById(id);
  if(!x) return;
  const v=await abmForm(x.type,x);
  if(!v) return;
  Object.assign(x,{name:v.name,price:v.price,category:v.category,unit:v.unit,components:v.components});
  toast("Guardado");
  render();
};

const addItem=async(type)=>{
  const v=await abmForm(type);
  if(!v) return;
  const id=v.id;
  if(store.abm.some(x=>x.id===id)) v.id=(type==="combo"?"C":"P")+Math.random().toString(36).slice(2,5).toUpperCase();
  store.abm.unshift({...v,active:true});
  toast("Creado");
  render();
};

const renderMenu=()=>{
  const items=menuItems().filter(x=>x.active);
  $("#menuCount").textContent=String(items.length);
  $("#menuGrid").innerHTML=items.map(x=>{
    const tag=x.type==="combo"?statusPill("Combo","neutral"):statusPill("Producto","neutral");
    return `<div class="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="font-semibold">${x.name}</div>
          <div class="mt-1 text-[11px] text-zinc-400">${x.category} · ${x.unit}</div>
        </div>
        <div class="text-right">
          <div class="font-semibold">${money(x.price)}</div>
          <div class="mt-2">${tag}</div>
        </div>
      </div>
      <div class="mt-3 flex items-center justify-between text-[12px] text-zinc-300">
        <span class="inline-flex items-center gap-2"><i class="bi bi-diagram-3 text-zinc-400"></i>${x.components.length} comp.</span>
        <button data-menu-remove="${x.id}" class="h-9 px-3 rounded-xl border border-white/10 bg-black/20 hover:bg-white/10 text-sm inline-flex items-center gap-2"><i class="bi bi-dash-lg"></i><span>Quitar</span></button>
      </div>
    </div>`;
  }).join("")||`<div class="text-sm text-zinc-400 p-3">Menú vacío</div>`;
  $$("[data-menu-remove]").forEach(b=>b.onclick=()=>{toggleMenu(b.dataset.menuRemove);render();toast("Actualizado")});
};

const pickMenuItems=async()=>{
  const opts=store.abm.map(x=>({id:x.id,label:`${x.name} · ${money(x.price)} · ${x.type==="combo"?"Combo":"Prod"} · ${x.unit}`,disabled:!x.active}));
  const html=`
    <div class="text-left">
      <div class="text-[12px] text-zinc-300 mb-3">Seleccioná items para el menú del día</div>
      <div class="max-h-[46vh] overflow-auto rounded-2xl border border-white/10 bg-white/5 p-2 space-y-1">
        ${opts.map(o=>`
          <label class="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 px-3 py-2 ${o.disabled?"opacity-40":""}">
            <input ${o.disabled?"disabled":""} type="checkbox" value="${o.id}" ${store.menu.includes(o.id)?"checked":""} class="accent-zinc-200">
            <span class="text-sm">${o.label}</span>
          </label>
        `).join("")}
      </div>
    </div>
  `;
  const r=await Swal.fire({title:"Menú del día",html,showCancelButton:true,confirmButtonText:"Guardar",cancelButtonText:"Cancelar",background:"#0a0a0a",color:"#e4e4e7",confirmButtonColor:"#27272a",cancelButtonColor:"#18181b",preConfirm:()=>$$('input[type="checkbox"]:checked',Swal.getHtmlContainer()).map(i=>i.value)});
  if(!r.isConfirmed) return;
  store.menu=r.value;
  toast("Menú guardado");
  render();
};

const renderStudent=()=>{
  const q=($("#studentSearch").value||"").trim().toLowerCase();
  const items=menuItems().filter(x=>x.active).filter(x=>!q||`${x.name} ${x.category}`.toLowerCase().includes(q));
  $("#studentGrid").innerHTML=items.map(x=>{
    const inCart=store.cart.find(c=>c.id===x.id)?.qty||0;
    return `<div class="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="font-semibold">${x.name}</div>
          <div class="mt-1 text-[11px] text-zinc-400">${x.category} · ${x.unit}</div>
        </div>
        <div class="text-right">
          <div class="font-semibold">${money(x.price)}</div>
          <div class="mt-2">${x.type==="combo"?statusPill("Combo","neutral"):statusPill("Producto","neutral")}</div>
        </div>
      </div>
      <div class="mt-4 flex items-center justify-between">
        <div class="inline-flex items-center gap-2 text-[12px] text-zinc-300">
          <i class="bi bi-diagram-3 text-zinc-400"></i><span>${x.components.length} comp.</span>
        </div>
        <div class="inline-flex items-center gap-2">
          <button data-dec="${x.id}" class="h-10 w-10 rounded-xl border border-white/10 bg-black/20 hover:bg-white/10 inline-flex items-center justify-center"><i class="bi bi-dash-lg"></i></button>
          <span class="min-w-[2ch] text-center text-sm font-semibold">${inCart}</span>
          <button data-inc="${x.id}" class="h-10 w-10 rounded-xl border border-white/10 bg-black/20 hover:bg-white/10 inline-flex items-center justify-center"><i class="bi bi-plus-lg"></i></button>
        </div>
      </div>
    </div>`;
  }).join("")||`<div class="text-sm text-zinc-400 p-3">Sin items</div>`;
  $$("[data-inc]").forEach(b=>b.onclick=()=>{cartAdd(b.dataset.inc);renderStudentCartBadge();renderStudent()});
  $$("[data-dec]").forEach(b=>b.onclick=()=>{cartDec(b.dataset.dec);renderStudentCartBadge();renderStudent()});
  renderStudentCartBadge();
};

const cartAdd=id=>{
  const item=getItemById(id);
  if(!item||!item.active||!store.menu.includes(id)) return;
  const it=store.cart.find(x=>x.id===id);
  if(it) it.qty++;
  else store.cart.push({id,qty:1});
};

const cartDec=id=>{
  const it=store.cart.find(x=>x.id===id);
  if(!it) return;
  it.qty--;
  if(it.qty<=0) store.cart=store.cart.filter(x=>x.id!==id);
};

const renderStudentCartBadge=()=>{
  const n=store.cart.reduce((s,x)=>s+x.qty,0);
  $("#cartBadge").textContent=String(n);
};

const openCart=async()=>{
  if(store.cart.length===0) return toast("Carrito vacío","info");
  const rows=store.cart.map(ci=>{
    const x=getItemById(ci.id);
    const line=(x?.price||0)*ci.qty;
    return `<div class="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-3 py-2">
      <div class="min-w-0">
        <div class="text-sm font-medium truncate">${x?.name||ci.id}</div>
        <div class="text-[11px] text-zinc-400">${ci.qty} · ${x?.unit||""}</div>
      </div>
      <div class="text-right">
        <div class="text-sm font-semibold">${money(line)}</div>
        <div class="mt-1 inline-flex items-center gap-1">
          <button data-cdec="${ci.id}" class="h-8 w-8 rounded-xl border border-white/10 bg-black/20 hover:bg-white/10 inline-flex items-center justify-center"><i class="bi bi-dash"></i></button>
          <button data-cinc="${ci.id}" class="h-8 w-8 rounded-xl border border-white/10 bg-black/20 hover:bg-white/10 inline-flex items-center justify-center"><i class="bi bi-plus"></i></button>
          <button data-crm="${ci.id}" class="h-8 w-8 rounded-xl border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 inline-flex items-center justify-center text-rose-200"><i class="bi bi-x"></i></button>
        </div>
      </div>
    </div>`;
  }).join("");
  const total=store.cart.reduce((s,ci)=>s+(getItemById(ci.id)?.price||0)*ci.qty,0);
  const html=`
    <div class="text-left">
      <div class="space-y-2 max-h-[42vh] overflow-auto">${rows}</div>
      <div class="mt-3 flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-3 py-2">
        <span class="text-sm text-zinc-300">Total</span>
        <span class="text-lg font-semibold">${money(total)}</span>
      </div>
      <div class="mt-3 grid grid-cols-2 gap-2">
        <button id="pay_cash" class="h-11 rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm inline-flex items-center justify-center gap-2"><i class="bi bi-cash-coin"></i><span>Pagar en caja</span></button>
        <button id="pay_mp" class="h-11 rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm inline-flex items-center justify-center gap-2"><i class="bi bi-credit-card"></i><span>Mercado Pago</span></button>
      </div>
    </div>
  `;
  await Swal.fire({
    title:"Carrito",
    html,
    showCancelButton:true,
    confirmButtonText:"Cerrar",
    cancelButtonText:"Vaciar",
    background:"#0a0a0a",
    color:"#e4e4e7",
    confirmButtonColor:"#27272a",
    cancelButtonColor:"#18181b",
    didOpen:()=>{
      $$("[data-cinc]",Swal.getHtmlContainer()).forEach(b=>b.onclick=()=>{cartAdd(b.dataset.cinc);Swal.close();openCart()});
      $$("[data-cdec]",Swal.getHtmlContainer()).forEach(b=>b.onclick=()=>{cartDec(b.dataset.cdec);Swal.close();openCart()});
      $$("[data-crm]",Swal.getHtmlContainer()).forEach(b=>b.onclick=()=>{store.cart=store.cart.filter(x=>x.id!==b.dataset.crm);Swal.close();openCart()});
      $("#pay_cash",Swal.getHtmlContainer()).onclick=()=>checkout("cash");
      $("#pay_mp",Swal.getHtmlContainer()).onclick=()=>checkout("mp");
    }
  }).then(async r=>{
    if(r.dismiss===Swal.DismissReason.cancel){
      const ok=(await confirmSwal("Vaciar carrito","Se eliminarán los items")).isConfirmed;
      if(ok){store.cart=[];toast("Carrito vacío");render()}
    }
  });
};

const checkout=async(pay)=>{
  const total=store.cart.reduce((s,ci)=>s+(getItemById(ci.id)?.price||0)*ci.qty,0);
  const txt=pay==="mp"?"Se simula pago Mercado Pago":"Pagás en efectivo al retirar";
  const ok=(await Swal.fire({
    title:"Confirmar pedido",
    html:`<div class="text-left space-y-2">
      <div class="text-sm text-zinc-300">${txt}</div>
      <div class="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-3 py-2">
        <span class="text-sm text-zinc-300">Total</span>
        <span class="text-lg font-semibold">${money(total)}</span>
      </div>
    </div>`,
    icon:"question",
    showCancelButton:true,
    confirmButtonText:"Crear ticket",
    cancelButtonText:"Cancelar",
    background:"#0a0a0a",
    color:"#e4e4e7",
    confirmButtonColor:"#27272a",
    cancelButtonColor:"#18181b"
  })).isConfirmed;
  if(!ok) return;
  const paid=pay==="mp";
  const o=mkOrder(store.cart.map(x=>({...x})),{pay,paid,accepted:null});
  store.orders.unshift(o);
  store.cart=[];
  toast("Ticket generado");
  await Swal.fire({
    title:"Tu ticket",
    html:`<div class="text-center">
      <div class="text-[12px] text-zinc-400">Mostralo en buffet</div>
      <div class="mt-3 text-3xl font-extrabold tracking-wider">${o.ticket}</div>
      <div class="mt-2">${statusPill(paid?"Pagado":"Pagar en caja",paid?"ok":"warn")} ${statusPill("Pendiente aceptación","neutral")}</div>
      <div class="mt-4 text-[12px] text-zinc-400">Hora · ${o.at}</div>
    </div>`,
    confirmButtonText:"Listo",
    background:"#0a0a0a",
    color:"#e4e4e7",
    confirmButtonColor:"#27272a"
  });
  render();
};

const renderOrders=()=>{
  const f=$("#ordersFilter").value;
  const list=store.orders.filter(o=>{
    if(f==="all") return true;
    if(f==="created") return o.accepted===null;
    if(f==="accepted") return o.accepted===true;
    if(f==="rejected") return o.accepted===false;
    if(f==="paid") return o.paid===true;
    if(f==="ready") return isOrderAssemblable(o);
    if(f==="done") return o.done===true;
    return true;
  });
  $("#ordersList").innerHTML=list.map(o=>{
    const mode=o.accepted===true?"ok":o.accepted===false?"bad":"neutral";
    const pay=o.paid?statusPill(o.pay==="mp"?"MP pagado":"Efectivo pagado","ok"):statusPill(o.pay==="mp"?"MP pendiente":"Efectivo pendiente","warn");
    const a=o.accepted===true?statusPill("Aceptado","ok"):o.accepted===false?statusPill("Rechazado","bad"):statusPill("Pendiente","neutral");
    const ready=isOrderAssemblable(o)?statusPill("Armable","ok"):statusPill("—","neutral");
    const done=o.done?statusPill("Finalizado","ok"):"";
    return `<button data-order="${o.id}" class="w-full text-left rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 p-3">
      <div class="flex items-center justify-between gap-2">
        <div class="font-semibold tracking-wider">${o.ticket}</div>
        <div class="flex items-center gap-1">${a}${pay}${ready}${done}</div>
      </div>
      <div class="mt-2 flex items-center justify-between text-[12px] text-zinc-400">
        <span>${o.items.reduce((s,i)=>s+i.qty,0)} ítems · ${o.at}</span>
        <span class="font-semibold text-zinc-200">${money(orderTotal(o))}</span>
      </div>
    </button>`;
  }).join("")||`<div class="text-sm text-zinc-400 p-3">Sin pedidos</div>`;
  $$("[data-order]").forEach(b=>b.onclick=()=>showOrderDetail(b.dataset.order));
  $("#orderDetail").innerHTML=`<div class="text-sm text-zinc-400">Seleccioná un pedido</div>`;
};

const showOrderDetail=id=>{
  const o=store.orders.find(x=>x.id===id);
  if(!o) return;
  const items=o.items.map(it=>{
    const x=getItemById(it.id);
    return `<div class="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2">
      <div class="min-w-0">
        <div class="text-sm font-medium truncate">${x?.name||it.id}</div>
        <div class="text-[11px] text-zinc-400">${it.qty} · ${x?.unit||""}</div>
      </div>
      <div class="text-sm font-semibold">${money((x?.price||0)*it.qty)}</div>
    </div>`;
  }).join("");
  const a=o.accepted===true?statusPill("Aceptado","ok"):o.accepted===false?statusPill("Rechazado","bad"):statusPill("Pendiente","neutral");
  const p=o.paid?statusPill(o.pay==="mp"?"MP pagado":"Efectivo pagado","ok"):statusPill(o.pay==="mp"?"MP pendiente":"Efectivo pendiente","warn");
  const ready=isOrderAssemblable(o)?statusPill("Armable","ok"):statusPill("No armable","neutral");
  const done=o.done?statusPill("Finalizado","ok"):"";
  const rej=o.rejected?`<div class="mt-3 rounded-2xl border border-rose-500/20 bg-rose-500/10 p-3 text-rose-200">
    <div class="text-sm font-semibold">Cancelado</div>
    <div class="mt-1 text-[12px]">${o.rejected.reason}${o.rejected.note?` · ${o.rejected.note}`:""}</div>
  </div>`:"";
  const btns=`
    <div class="mt-3 grid grid-cols-2 gap-2">
      <button data-accept="${o.id}" class="h-10 rounded-xl border border-emerald-500/20 bg-emerald-500/10 hover:bg-emerald-500/20 text-sm inline-flex items-center justify-center gap-2 text-emerald-200"><i class="bi bi-check2"></i><span>Aceptar</span></button>
      <button data-reject="${o.id}" class="h-10 rounded-xl border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 text-sm inline-flex items-center justify-center gap-2 text-rose-200"><i class="bi bi-x-lg"></i><span>Rechazar</span></button>
    </div>
    <div class="mt-2 grid grid-cols-2 gap-2">
      <button data-markpaid="${o.id}" class="h-10 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm inline-flex items-center justify-center gap-2"><i class="bi bi-receipt"></i><span>Marcar pagado</span></button>
      <button data-toggle-done="${o.id}" class="h-10 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm inline-flex items-center justify-center gap-2"><i class="bi bi-check2-circle"></i><span>${o.done?"Reabrir":"Finalizar"}</span></button>
    </div>
  `;
  $("#orderDetail").innerHTML=`
    <div class="rounded-2xl border border-white/10 bg-white/5 p-3">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="text-base font-semibold tracking-wider">${o.ticket}</div>
          <div class="mt-1 text-[12px] text-zinc-400">${o.at} · ${o.pay==="mp"?"Mercado Pago":"Efectivo"}</div>
        </div>
        <div class="text-right">
          <div class="text-lg font-semibold">${money(orderTotal(o))}</div>
          <div class="mt-2 flex justify-end gap-1">${a}${p}${ready}${done}</div>
        </div>
      </div>
      <div class="mt-3 space-y-2">${items}</div>
      ${rej}
      ${btns}
      <div class="mt-3 rounded-2xl border border-white/10 bg-black/20 p-3">
        <div class="text-[11px] text-zinc-400">Historial</div>
        <div class="mt-2 space-y-1 text-[12px] text-zinc-300">${o.history.slice().reverse().map(h=>`<div class="flex items-center justify-between"><span>${h.s}</span><span class="text-zinc-500">${h.t}</span></div>`).join("")}</div>
      </div>
    </div>
  `;
  $("[data-accept]")?.addEventListener("click",()=>acceptOrder(o.id));
  $("[data-reject]")?.addEventListener("click",()=>rejectOrder(o.id));
  $("[data-markpaid]")?.addEventListener("click",()=>markPaid(o.id));
  $("[data-toggle-done]")?.addEventListener("click",()=>toggleDone(o.id));
};

const acceptOrder=async(id)=>{
  const o=store.orders.find(x=>x.id===id);
  if(!o||o.accepted===true||o.accepted===false) return;
  const ok=(await confirmSwal("Aceptar pedido","Pasa a estado aceptado")).isConfirmed;
  if(!ok) return;
  o.accepted=true;
  o.history.push({t:now(),s:"Aceptado"});
  toast("Aceptado");
  render();
};

const rejectOrder=async(id)=>{
  const o=store.orders.find(x=>x.id===id);
  if(!o||o.accepted===false) return;
  const {isConfirmed,value}=await Swal.fire({
    title:"Rechazar pedido",
    html:`<div class="text-left space-y-2">
      <div class="text-[12px] text-zinc-300">Motivo</div>
      <textarea id="rej_reason" class="w-full min-h-[90px] p-3 rounded-2xl border border-white/10 bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/20 text-sm" placeholder="Ej: Sin stock de papas..."></textarea>
      <label class="flex items-center gap-2 text-sm text-zinc-300 mt-2">
        <input id="rej_refund" type="checkbox" class="accent-zinc-200" ${o.paid&&o.pay==="mp"?"checked":""} ${o.pay==="mp"?"":"disabled"}>
        <span>Devolver dinero (MP)</span>
      </label>
      <div class="text-[12px] text-zinc-300">Nota al alumno (opcional)</div>
      <input id="rej_note" class="w-full h-10 px-3 rounded-xl border border-white/10 bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/20 text-sm" placeholder="Ej: Rehacé sin el item fuera de stock">
    </div>`,
    showCancelButton:true,
    confirmButtonText:"Rechazar",
    cancelButtonText:"Cancelar",
    background:"#0a0a0a",
    color:"#e4e4e7",
    confirmButtonColor:"#7f1d1d",
    cancelButtonColor:"#18181b",
    preConfirm:()=>{
      const reason=$("#rej_reason",Swal.getHtmlContainer()).value.trim();
      const refund=$("#rej_refund",Swal.getHtmlContainer()).checked;
      const note=$("#rej_note",Swal.getHtmlContainer()).value.trim();
      if(!reason) return Swal.showValidationMessage("Ingresá un motivo");
      return {reason,refund,note};
    }
  });
  if(!isConfirmed) return;
  o.accepted=false;
  o.rejected={at:now(),...value};
  o.history.push({t:now(),s:"Rechazado"});
  toast("Rechazado","warning");
  render();
};

const markPaid=async(id)=>{
  const o=store.orders.find(x=>x.id===id);
  if(!o||o.paid) return;
  const ok=(await confirmSwal("Marcar pagado","Se simula cobro en caja")).isConfirmed;
  if(!ok) return;
  o.paid=true;
  o.pay="cash";
  o.history.push({t:now(),s:"Pagado"});
  toast("Pagado");
  render();
};

const toggleDone=async(id)=>{
  const o=store.orders.find(x=>x.id===id);
  if(!o||o.accepted!==true||!o.paid||o.rejected) return toast("Requiere aceptado + pagado","info");
  if(!isOrderAssemblable(o) && !o.done) return toast("Aún no armable","info");
  const ok=(await confirmSwal(o.done?"Reabrir":"Finalizar",o.done?"Vuelve a armado":"Queda cerrado")).isConfirmed;
  if(!ok) return;
  o.done=!o.done;
  o.history.push({t:now(),s:o.done?"Finalizado":"Reabierto"});
  toast(o.done?"Finalizado":"Reabierto");
  render();
};

const renderCash=()=>{
  const pending=store.orders.filter(o=>o.accepted===true && o.pay==="cash" && !o.paid && !o.rejected);
  $("#cashPendingCount").textContent=`${pending.length} pedidos`;
  $("#cashList").innerHTML=pending.map(o=>`
    <div class="rounded-2xl border border-white/10 bg-white/5 p-3 flex items-center justify-between gap-2">
      <div>
        <div class="font-semibold tracking-wider">${o.ticket}</div>
        <div class="mt-1 text-[12px] text-zinc-400">${o.items.reduce((s,i)=>s+i.qty,0)} ítems · ${money(orderTotal(o))}</div>
      </div>
      <button data-cashpay="${o.id}" class="h-10 px-3 rounded-xl border border-white/10 bg-black/20 hover:bg-white/10 text-sm inline-flex items-center gap-2"><i class="bi bi-receipt-cutoff"></i><span>Cobrar</span></button>
    </div>
  `).join("")||`<div class="text-sm text-zinc-400 p-3">Sin pendientes</div>`;
  $$("[data-cashpay]").forEach(b=>b.onclick=()=>markPaid(b.dataset.cashpay));
};

const cashFind=()=>{
  const t=($("#cashTicket").value||"").trim().toUpperCase();
  if(!t) return toast("Ingresá un ticket","info");
  const o=store.orders.find(x=>x.ticket===t);
  if(!o) return Swal.fire({icon:"error",title:"No encontrado",text:"Ticket inexistente",background:"#0a0a0a",color:"#e4e4e7",confirmButtonColor:"#27272a"});
  showOrderDetail(o.id);
  setActive("orders");
};

const kitchenKey=c=>`${c.name}__${c.u}`;
const computeKitchen=()=>{
  const prodOrders=store.orders.filter(o=>o.accepted===true && o.paid===true && !o.rejected && !o.done);
  const agg=new Map();
  prodOrders.forEach(o=>{
    o.items.forEach(it=>{
      const item=getItemById(it.id);
      if(!item) return;
      item.components.forEach(c=>{
        const key=kitchenKey(c);
        const qty=c.qty*it.qty;
        const prev=agg.get(key)||{name:c.name,u:c.u,qty:0,state:"pending",note:""};
        prev.qty+=qty;
        agg.set(key,prev);
      });
    });
  });
  const prev=store.kitchen||{};
  const next={};
  [...agg.values()].sort((a,b)=>a.name.localeCompare(b.name)).forEach(x=>{
    const key=kitchenKey(x);
    const p=prev[key];
    next[key]={...x,state:p?.state||"pending",note:p?.note||""};
  });
  store.kitchen=next;
  return prodOrders;
};

const kitchenStatePill=s=>{
  if(s==="done") return statusPill("Terminado","ok");
  if(s==="issue") return statusPill("Incidente","bad");
  return statusPill("Pendiente","neutral");
};

const renderKitchen=()=>{
  const prodOrders=computeKitchen();
  const items=Object.values(store.kitchen);
  $("#kitchenOrders").textContent=String(prodOrders.length);
  $("#kitchenItems").textContent=String(items.length);
  $("#kitchenTable").innerHTML=items.map(x=>`
    <tr class="bg-transparent">
      <td class="px-3 py-3 font-medium">${x.name}</td>
      <td class="px-3 py-3 text-zinc-300">${x.qty}${x.u}</td>
      <td class="px-3 py-3">${kitchenStatePill(x.state)}</td>
      <td class="px-3 py-3 text-right">
        <div class="inline-flex items-center gap-2">
          <button data-kdone="${kitchenKey(x)}" class="h-9 px-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 hover:bg-emerald-500/20 text-sm inline-flex items-center gap-2 text-emerald-200"><i class="bi bi-check2"></i><span>OK</span></button>
          <button data-kissue="${kitchenKey(x)}" class="h-9 px-3 rounded-xl border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 text-sm inline-flex items-center gap-2 text-rose-200"><i class="bi bi-exclamation-triangle"></i><span>Inc</span></button>
        </div>
      </td>
    </tr>
  `).join("")||`<tr><td colspan="4" class="px-3 py-6 text-center text-sm text-zinc-400">Sin producción (aceptado + pagado)</td></tr>`;
  $$("[data-kdone]").forEach(b=>b.onclick=()=>setKitchenState(b.dataset.kdone,"done"));
  $$("[data-kissue]").forEach(b=>b.onclick=()=>setKitchenIssue(b.dataset.kissue));
};

const setKitchenState=(key,state)=>{
  if(!store.kitchen[key]) return;
  store.kitchen[key].state=state;
  store.kitchen[key].note=state==="done"?"":store.kitchen[key].note;
  toast(state==="done"?"Marcado terminado":"Actualizado");
  render();
};

const setKitchenIssue=async(key)=>{
  if(!store.kitchen[key]) return;
  const {isConfirmed,value}=await Swal.fire({
    title:"Incidente",
    html:`<div class="text-left">
      <div class="text-[12px] text-zinc-300 mb-2">Detalle</div>
      <input id="k_note" class="w-full h-10 px-3 rounded-xl border border-white/10 bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/20 text-sm" placeholder="Ej: Falta ingrediente">
    </div>`,
    showCancelButton:true,
    confirmButtonText:"Guardar",
    cancelButtonText:"Cancelar",
    background:"#0a0a0a",
    color:"#e4e4e7",
    confirmButtonColor:"#7f1d1d",
    cancelButtonColor:"#18181b",
    preConfirm:()=>$("#k_note",Swal.getHtmlContainer()).value.trim()
  });
  if(!isConfirmed) return;
  store.kitchen[key].state="issue";
  store.kitchen[key].note=value||"Incidente";
  toast("Incidente marcado","warning");
  render();
};

const requiredComponentsForOrder=o=>{
  const req=new Map();
  o.items.forEach(it=>{
    const item=getItemById(it.id);
    if(!item) return;
    item.components.forEach(c=>{
      const key=kitchenKey(c);
      req.set(key,(req.get(key)||0)+c.qty*it.qty);
    });
  });
  return [...req.keys()];
};

const isOrderAssemblable=o=>{
  if(!o||o.accepted!==true||!o.paid||o.rejected||o.done) return false;
  const req=requiredComponentsForOrder(o);
  if(req.length===0) return false;
  return req.every(k=>store.kitchen[k]?.state==="done");
};

const renderAssembly=()=>{
  computeKitchen();
  const list=store.orders.filter(o=>isOrderAssemblable(o));
  $("#assemblyCount").textContent=`${list.length} pedidos`;
  $("#assemblyList").innerHTML=list.map(o=>{
    const items=o.items.map(it=>`${it.qty}× ${getItemById(it.id)?.name||it.id}`).join(" · ");
    return `<div class="rounded-2xl border border-white/10 bg-white/5 p-3">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="font-semibold tracking-wider">${o.ticket}</div>
          <div class="mt-1 text-[12px] text-zinc-400 truncate">${items}</div>
        </div>
        <div class="text-right">
          <div class="text-sm font-semibold">${money(orderTotal(o))}</div>
          <div class="mt-2">${statusPill("Armable","ok")}</div>
        </div>
      </div>
      <div class="mt-3 flex items-center justify-between">
        <div class="text-[12px] text-zinc-400">${o.at}</div>
        <div class="flex items-center gap-2">
          <button data-asm="${o.id}" class="h-10 px-3 rounded-xl border border-white/10 bg-black/20 hover:bg-white/10 text-sm inline-flex items-center gap-2"><i class="bi bi-box2-heart"></i><span>Finalizar</span></button>
        </div>
      </div>
    </div>`;
  }).join("")||`<div class="text-sm text-zinc-400 p-3">Sin pedidos armables</div>`;
  $$("[data-asm]").forEach(b=>b.onclick=()=>toggleDone(b.dataset.asm));
};

const renderSummary=()=>{
  computeKitchen();
  const totalOrders=store.orders.length;
  const accepted=store.orders.filter(o=>o.accepted===true).length;
  const rejected=store.orders.filter(o=>o.accepted===false).length;
  const done=store.orders.filter(o=>o.done).length;
  const paidAcc=store.orders.filter(o=>o.paid&&o.accepted===true);
  const total=paidAcc.reduce((s,o)=>s+orderTotal(o),0);
  const mp=paidAcc.filter(o=>o.pay==="mp").reduce((s,o)=>s+orderTotal(o),0);
  const cash=paidAcc.filter(o=>o.pay==="cash").reduce((s,o)=>s+orderTotal(o),0);
  const kd=Object.values(store.kitchen).filter(x=>x.state==="done").length;
  const ki=Object.values(store.kitchen).filter(x=>x.state==="issue").length;
  $("#sumOrders").textContent=String(totalOrders);
  $("#sumAccepted").textContent=String(accepted);
  $("#sumRejected").textContent=String(rejected);
  $("#sumDone").textContent=String(done);
  $("#sumTotal").textContent=money(total);
  $("#sumMP").textContent=money(mp);
  $("#sumCash").textContent=money(cash);
  $("#sumKitchenDone").textContent=String(kd);
  $("#sumKitchenIssues").textContent=String(ki);

  $("#summaryList").innerHTML=store.orders.map(o=>{
    const a=o.accepted===true?statusPill("Aceptado","ok"):o.accepted===false?statusPill("Rechazado","bad"):statusPill("Pendiente","neutral");
    const p=o.paid?statusPill(o.pay==="mp"?"MP":"Efectivo","ok"):statusPill("No pagado","warn");
    const d=o.done?statusPill("Finalizado","ok"):isOrderAssemblable(o)?statusPill("Armable","ok"):statusPill("—","neutral");
    return `<div class="rounded-2xl border border-white/10 bg-white/5 p-3 flex items-center justify-between gap-2">
      <div class="min-w-0">
        <div class="font-semibold tracking-wider">${o.ticket}</div>
        <div class="mt-1 text-[12px] text-zinc-400">${o.at} · ${o.items.reduce((s,i)=>s+i.qty,0)} ítems</div>
      </div>
      <div class="text-right">
        <div class="text-sm font-semibold">${money(orderTotal(o))}</div>
        <div class="mt-2 flex justify-end gap-1">${a}${p}${d}</div>
      </div>
    </div>`;
  }).join("")||`<div class="text-sm text-zinc-400 p-3">—</div>`;
};

const render=()=>{
  bindNav();
  kpis();
  actions();
  if(store.active==="abm") renderABM();
  if(store.active==="menu") renderMenu();
  if(store.active==="student") renderStudent();
  if(store.active==="orders") renderOrders();
  if(store.active==="cash") renderCash();
  if(store.active==="kitchen") renderKitchen();
  if(store.active==="assembly") renderAssembly();
  if(store.active==="summary") renderSummary();
};

const bind=()=>{
  $("#btnDrawer").onclick=drawer.open;
  $("#btnCloseDrawer").onclick=drawer.close;
  $("#drawerBackdrop").onclick=drawer.close;

  $("#btnSeed").onclick=()=>{seed();toast("Demo cargada");render()};
  $("#btnReset").onclick=async()=>{
    const ok=(await confirmSwal("Reset","Se borra todo el estado")).isConfirmed;
    if(!ok) return;
    store.abm=[];store.menu=[];store.cart=[];store.orders=[];store.kitchen={};
    $("#abmDetail").innerHTML="";$("#abmDetailHint").textContent="Seleccioná un ítem";
    toast("Reset listo");
    render();
  };

  $("#btnAddProduct").onclick=()=>addItem("product");
  $("#btnAddCombo").onclick=()=>addItem("combo");
  $("#abmSearch").oninput=()=>renderABM();
  $("#btnExportAbm").onclick=async()=>{
    await Swal.fire({title:"Catálogo (mock)",html:`<pre class="text-left text-[12px] whitespace-pre-wrap">${JSON.stringify(store.abm,null,2)}</pre>`,confirmButtonText:"Cerrar",background:"#0a0a0a",color:"#e4e4e7",confirmButtonColor:"#27272a",width:900});
  };

  $("#btnAddToMenu").onclick=pickMenuItems;
  $("#btnClearMenu").onclick=async()=>{
    const ok=(await confirmSwal("Vaciar menú","Se oculta para alumnos")).isConfirmed;
    if(!ok) return;
    store.menu=[];
    toast("Menú vacío");
    render();
  };

  $("#studentSearch").oninput=()=>renderStudent();
  $("#btnOpenCart").onclick=openCart;

  $("#ordersFilter").onchange=()=>renderOrders();

  $("#btnCashFind").onclick=cashFind;
  $("#cashTicket").addEventListener("keydown",e=>{if(e.key==="Enter") cashFind()});

  $("#btnKitchenReset").onclick=()=>{computeKitchen();toast("Recalculado");renderKitchen();renderAssembly();kpis();};
  $("#btnAssemblyRefresh").onclick=()=>{computeKitchen();toast("Actualizado");renderAssembly();kpis();};

  $("#btnPrint").onclick=()=>window.print();
};

seed();
bind();
setActive("abm");