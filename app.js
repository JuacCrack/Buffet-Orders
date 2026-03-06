const $ = (s, r = document) => r.querySelector(s)
const $$ = (s, r = document) => [...r.querySelectorAll(s)]
const fmt = (n) => new Intl.NumberFormat("es-AR").format(n)
const now = () => new Date().toISOString()
const uid = () => crypto.getRandomValues(new Uint32Array(2)).join("").slice(0, 10)

const LS = {
  get: (k, d) => {
    try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d }
  },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  del: (k) => localStorage.removeItem(k),
}

const SESSION_KEY = "devfalls_session"
const STATE_KEY = "devfalls_state"

const Status = {
  CREATED: "Creada",
  PENDING_PAYMENT: "Pendiente pago",
  PAID: "Pagada",
  ACCEPTED: "Aceptada",
  REJECTED: "Rechazada",
  CANCELLED: "Cancelada",
  PREPARING: "En preparación",
  READY_TO_ASSEMBLE: "Armable",
  ASSEMBLING: "En armado",
  READY: "Lista",
  DELIVERED: "Entregada",
  INCIDENT: "Incidencia",
}

const seedState = () => ({
  menu: {
    date: new Date().toLocaleDateString("es-AR"),
    published: true,
    window: { from: "10:30", to: "13:30" },
    items: [
      { id: "i1", name: "Milanesa con puré", price: 3500, available: 40, operational: [{ k: "milanesa", qty: 1 }, { k: "pure", qty: 1 }] },
      { id: "i2", name: "Arroz con pollo", price: 3200, available: 45, operational: [{ k: "arroz", qty: 1 }, { k: "pollo", qty: 1 }] },
      { id: "i3", name: "Empanadas (x2)", price: 2800, available: 60, operational: [{ k: "empanada", qty: 2 }] },
      { id: "i4", name: "Agua", price: 900, available: 120, operational: [{ k: "agua", qty: 1 }] },
    ],
  },
  orders: [],
  kitchen: {
    stock: {
      milanesa: { name: "Milanesa", required: 0, done: 0 },
      pure: { name: "Puré", required: 0, done: 0 },
      arroz: { name: "Arroz", required: 0, done: 0 },
      pollo: { name: "Pollo", required: 0, done: 0 },
      empanada: { name: "Empanada", required: 0, done: 0 },
      agua: { name: "Agua", required: 0, done: 0 },
    },
  },
  assembly: { locks: {} },
  delivery: { history: [] },
  families: {
    parents: [
      { id: "p1", name: "Martín Velasco", dni: "30.123.456", phone: "11 5555-0101", email: "martin@demo.com", children: ["c1","c2"], credit: 100000 },
      { id: "p2", name: "Laura Gómez", dni: "27.987.654", phone: "11 5555-0202", email: "laura@demo.com", children: ["c3"], credit: 0 },
    ],
    children: [
      { id: "c1", name: "Tobías Velasco", course: "5°B", dni: "55.111.222" },
      { id: "c2", name: "Sofía Velasco", course: "3°A", dni: "56.333.444" },
      { id: "c3", name: "Benjamín Gómez", course: "4°B", dni: "54.777.888" },
      { id: "c4", name: "Emma Fernández", course: "2°C", dni: "57.999.000" },
    ],
    activeParentId: "p1",
    spend: [],
  },
  dining: {
    date: new Date().toLocaleDateString("es-AR"),
    attendance: [],
  },
  metrics: {
    kpis: { avgPrepMin: 14, avgAssembleMin: 6, incidentsRate: 2.1, throughput: 78 },
    charts: {
      ordersByStatus: { labels: Object.values(Status), values: [] },
      topItems: { labels: ["Milanesa", "Arroz+Pollo", "Empanadas", "Agua"], values: [22, 17, 31, 44] },
    },
  },
})

const state = LS.get(STATE_KEY, seedState())
const save = () => LS.set(STATE_KEY, state)

const session = () => LS.get(SESSION_KEY, null)
const setSession = (s) => LS.set(SESSION_KEY, s)
const clearSession = () => LS.del(SESSION_KEY)

const auth = {
  login: (u, p) => ({ user: (u || "demo").trim() || "demo", role: "admin", at: now() }),
}

const routes = ["menu", "families", "dining", "shop", "orders", "kitchen", "assembly", "delivery", "metrics"]
let route = "menu"
let charts = {}

const badge = (t, variant = "light") => `<span class="badge badge-${variant}">${t}</span>`
const money = (n) => `$ ${fmt(n)}`
const roleLabel = () => "Demo"
const childById = (id) => state.families.children.find((c) => c.id === id)
const parentById = (id) => state.families.parents.find((p) => p.id === id)
const activeParent = () => parentById(state.families.activeParentId) || state.families.parents[0]
const ensureAttendance = () => {
  if (state.dining.attendance.length) return
  const rows = state.families.children.map((c) => ({ id: `a-${uid()}`, childId: c.id, date: state.dining.date, attended: null, verified: false, at: null }))
  state.dining.attendance = rows
}
const attendanceCount = () => state.dining.attendance.filter((a) => a.attended === true && a.verified).length

const computeKitchenRequired = () => {
  Object.values(state.kitchen.stock).forEach((x) => (x.required = 0))
  const eligible = state.orders.filter((o) => o.paid && o.accepted && ![Status.REJECTED, Status.CANCELLED].includes(o.status))
  for (const o of eligible) {
    for (const it of o.items) {
      const menuItem = state.menu.items.find((m) => m.id === it.itemId)
      for (const op of menuItem.operational) {
        const k = state.kitchen.stock[op.k]
        if (k) k.required += op.qty * it.qty
      }
    }
  }
}

const computeArmable = () => {
  computeKitchenRequired()
  const availableOps = Object.fromEntries(Object.entries(state.kitchen.stock).map(([k, v]) => [k, Math.max(0, v.done)]))
  const canMakeOrder = (o) => {
    const need = {}
    for (const it of o.items) {
      const menuItem = state.menu.items.find((m) => m.id === it.itemId)
      for (const op of menuItem.operational) need[op.k] = (need[op.k] || 0) + op.qty * it.qty
    }
    return Object.entries(need).every(([k, q]) => (availableOps[k] || 0) >= q)
  }
  const eligible = state.orders.filter((o) => o.paid && o.accepted && ![Status.REJECTED, Status.CANCELLED].includes(o.status))
  eligible.forEach((o) => {
    if (o.status === Status.ACCEPTED) o.status = Status.PREPARING
    if (canMakeOrder(o)) o.status = Status.READY_TO_ASSEMBLE
  })
}

const stats = () => {
  ensureAttendance()
  const total = state.orders.length
  const paid = state.orders.filter((o) => o.paid).length
  const accepted = state.orders.filter((o) => o.accepted).length
  const armable = state.orders.filter((o) => o.status === Status.READY_TO_ASSEMBLE).length
  $("#statOrders").textContent = total
  $("#statPaid").textContent = paid
  $("#statAccepted").textContent = accepted
  $("#statArmable").textContent = armable
  $("#statAttendance").textContent = attendanceCount()
}

const navSetActive = () => {
  $$("[data-route]").forEach((b) => b.classList.remove("active-nav"))
  $(`[data-route="${route}"]`)?.classList.add("active-nav")
}

const pageMeta = (t, s) => {
  $("#pageTitle").textContent = t
  $("#pageSubtitle").textContent = s
}

const chargeCredit = async (parentId) => {
  const p = parentById(parentId)
  if (!p) return
  const { value } = await Swal.fire({
    title: "Cargar crédito",
    html: `<div class="grid gap-2 text-left">
      <input id="cAmount" class="input" inputmode="numeric" placeholder="Monto (ej: 100000)" value="100000" />
      <select id="cMethod" class="input">
        <option value="Mercado Pago">Mercado Pago</option>
        <option value="Tarjeta">Tarjeta</option>
        <option value="Transferencia">Transferencia</option>
      </select>
    </div>`,
    confirmButtonText: "Cargar",
    showCancelButton: true,
    preConfirm: () => ({ amount: Number($("#cAmount").value), method: $("#cMethod").value }),
  })
  if (!value?.amount || value.amount <= 0) return
  p.credit += value.amount
  state.families.spend.unshift({ id: `t-${uid()}`, at: now(), parentId, type: "CREDIT_TOPUP", amount: value.amount, method: value.method })
  save()
  render()
  Swal.fire({ icon: "success", title: "Crédito cargado", text: `${p.name}: ${money(p.credit)}` })
}

const registerParentFlow = async () => {
  const r1 = await Swal.fire({
    title: "Registro (Padre/Madre)",
    html: `<div class="grid gap-2 text-left">
      <input id="rpName" class="input" placeholder="Nombre y apellido" value="Padre Demo" />
      <input id="rpDni" class="input" placeholder="DNI" value="30.000.000" />
      <input id="rpMail" class="input" placeholder="Email" value="padre@demo.com" />
      <input id="rpPhone" class="input" placeholder="Teléfono" value="11 5555-0303" />
    </div>`,
    confirmButtonText: "Crear cuenta",
    showCancelButton: true,
    preConfirm: () => ({
      name: $("#rpName").value.trim(),
      dni: $("#rpDni").value.trim(),
      email: $("#rpMail").value.trim(),
      phone: $("#rpPhone").value.trim(),
    }),
  })
  if (!r1.value?.name) return
  const pid = `p-${uid()}`
  state.families.parents.unshift({ id: pid, name: r1.value.name, dni: r1.value.dni, email: r1.value.email, phone: r1.value.phone, children: [], credit: 0 })
  state.families.activeParentId = pid
  const r2 = await Swal.fire({
    title: "Asociar hijos/as",
    html: `<div class="grid gap-2 text-left">
      <div class="text-sm text-gray-500">Agregá 1 o 2 hijos/as para la demo.</div>
      <input id="ch1" class="input" placeholder="Nombre hijo/a 1" value="Hijo Demo 1" />
      <input id="cc1" class="input" placeholder="Curso" value="5°B" />
      <input id="ch2" class="input" placeholder="Nombre hijo/a 2 (opcional)" value="Hijo Demo 2" />
      <input id="cc2" class="input" placeholder="Curso (opcional)" value="3°A" />
    </div>`,
    confirmButtonText: "Asociar",
    showCancelButton: true,
    preConfirm: () => ({
      a: { name: $("#ch1").value.trim(), course: $("#cc1").value.trim() },
      b: { name: $("#ch2").value.trim(), course: $("#cc2").value.trim() },
    }),
  })
  if (!r2.value?.a?.name) return
  const addChild = (x) => {
    const cid = `c-${uid()}`
    state.families.children.unshift({ id: cid, name: x.name, course: x.course || "—", dni: String(Math.floor(50_000_000 + Math.random() * 9_000_000)).replace(/\B(?=(\d{3})+(?!\d))/g,".") })
    parentById(pid).children.push(cid)
  }
  addChild(r2.value.a)
  if (r2.value.b?.name) addChild(r2.value.b)
  ensureAttendance()
  save()
  await Swal.fire({ icon: "success", title: "Cuenta creada", text: "Familia registrada y hijos/as asociados (mock)." })
  await chargeCredit(pid)
}

const spendFromCredit = (parentId, amount, meta) => {
  const p = parentById(parentId)
  if (!p) return { ok: false }
  const before = p.credit
  const after = before - amount
  p.credit = Math.max(0, after)
  state.families.spend.unshift({ id: `s-${uid()}`, at: now(), parentId, type: "SPEND", amount, meta, insufficient: after < 0 })
  return { ok: after >= 0, insufficient: after < 0 }
}

const morosos = () => {
  const out = new Map()
  for (const s of state.families.spend.filter((x) => x.type === "SPEND" && x.insufficient)) {
    const p = parentById(s.parentId)
    if (!p) continue
    out.set(p.id, { parent: p, count: (out.get(p.id)?.count || 0) + 1, debt: (out.get(p.id)?.debt || 0) + Math.abs((p.credit - 0) - 0) })
  }
  const alsoNoCredit = state.families.parents.filter((p) => p.credit === 0 && state.families.spend.some((s) => s.parentId === p.id && s.type === "SPEND"))
  alsoNoCredit.forEach((p) => { if (!out.has(p.id)) out.set(p.id, { parent: p, count: 1, debt: 0 }) })
  return [...out.values()]
}

const render = () => {
  navSetActive()
  stats()
  const el = $("#content")
  if (!el) return

  if (route === "families") {
    pageMeta("Familias", "Padres/madres, hijos/as asociados y línea de crédito")
    const ap = activeParent()
    const children = ap?.children?.map(childById).filter(Boolean) || []
    el.innerHTML = `
      <div class="grid lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 card border border-black/10 p-6 shadow-soft">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Padre/Madre activo</div>
              <div class="text-2xl font-black tracking-tight mt-1">${ap?.name || "—"}</div>
              <div class="text-sm text-gray-500 mt-1">${ap?.email || ""} · ${ap?.phone || ""}</div>
            </div>
            <div class="text-right">
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Crédito</div>
              <div class="text-2xl font-black mt-1">${money(ap?.credit || 0)}</div>
              <div class="mt-2 flex justify-end gap-2">
                <button id="btnTopup" class="btn btn-primary"><i class="bi bi-plus-circle"></i> Cargar</button>
                <button id="btnSwitchParent" class="btn btn-ghost ring-soft"><i class="bi bi-shuffle"></i></button>
              </div>
            </div>
          </div>

          <div class="mt-6 overflow-hidden rounded-2xl border border-black/10">
            <table class="table">
              <thead><tr><th>Hijo/a</th><th>Curso</th><th>DNI</th><th class="text-right">Acción</th></tr></thead>
              <tbody>
                ${children.length ? children.map((c) => `
                  <tr>
                    <td class="font-black">${c.name}</td>
                    <td>${c.course}</td>
                    <td class="text-gray-600">${c.dni}</td>
                    <td class="text-right">
                      <button class="btn btn-ghost ring-soft" data-act="spendDemo" data-child="${c.id}">
                        <i class="bi bi-bag"></i> Simular gasto
                      </button>
                    </td>
                  </tr>
                `).join("") : `<tr><td colspan="4" class="text-gray-500">Asociá hijos/as para habilitar crédito.</td></tr>`}
              </tbody>
            </table>
          </div>

          <div class="mt-6 p-4 rounded-2xl border border-black/10">
            <div class="font-black">Idea</div>
            <div class="text-sm text-gray-500 mt-1">Los padres cargan un monto mensual y el consumo de buffet/comedor descuenta del crédito.</div>
          </div>
        </div>

        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Acciones</div>
          <div class="mt-4 grid gap-2">
            <button id="btnRegisterParent" class="btn btn-primary justify-center"><i class="bi bi-person-plus"></i> Registrar familia</button>
            <button id="btnGoDining" class="btn btn-ghost ring-soft justify-center"><i class="bi bi-clipboard-check"></i> Ir a Comedor</button>
            <button id="btnGoShop2" class="btn btn-ghost ring-soft justify-center"><i class="bi bi-bag-check"></i> Ir a Compra</button>
          </div>
          <div class="mt-6 p-4 rounded-2xl border border-black/10">
            <div class="font-black">Demo</div>
            <div class="text-sm text-gray-500 mt-1">Podés cambiar el padre/madre activo y cargar crédito para mostrar el flujo.</div>
          </div>
        </div>
      </div>
    `
    $("#btnTopup").onclick = () => chargeCredit(ap.id)
    $("#btnRegisterParent").onclick = () => registerParentFlow().then(render)
    $("#btnGoDining").onclick = () => (route = "dining", render())
    $("#btnGoShop2").onclick = () => (route = "shop", render())
    $("#btnSwitchParent").onclick = async () => {
      const opts = Object.fromEntries(state.families.parents.map((p) => [p.id, `${p.name} · ${money(p.credit)}`]))
      const { value } = await Swal.fire({ title: "Cambiar padre/madre", input: "select", inputOptions: opts, inputValue: state.families.activeParentId, showCancelButton: true, confirmButtonText: "Cambiar" })
      if (!value) return
      state.families.activeParentId = value
      save()
      render()
    }
    $$('[data-act="spendDemo"]').forEach((b) => {
      b.onclick = async () => {
        const child = childById(b.dataset.child)
        const ap = activeParent()
        const { value } = await Swal.fire({ title: `Simular consumo (${child?.name || ""})`, input: "number", inputValue: 15000, showCancelButton: true, confirmButtonText: "Consumir" })
        const amt = Number(value)
        if (!amt || amt <= 0) return
        const r = spendFromCredit(ap.id, amt, { childId: child?.id, kind: "BUFFET" })
        save()
        if (!r.ok) Swal.fire({ icon: "warning", title: "Crédito insuficiente", text: "Se registró consumo y queda como moroso (mock)." })
        else Swal.fire({ icon: "success", title: "Consumo registrado", text: `${money(amt)} descontados. Crédito: ${money(ap.credit)}` })
        render()
      }
    })
    return
  }

  if (route === "dining") {
    pageMeta("Comedor", "Listado de alumnos y asistencia con validación por huella (mock)")
    ensureAttendance()
    const rows = state.dining.attendance.map((a) => ({ a, c: childById(a.childId) })).filter((x) => x.c)
    const total = rows.length
    const ok = rows.filter((x) => x.a.attended === true && x.a.verified).length
    const no = rows.filter((x) => x.a.attended === false && x.a.verified).length
    el.innerHTML = `
      <div class="grid lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 card border border-black/10 p-6 shadow-soft">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Asistencia del día</div>
              <div class="text-2xl font-black tracking-tight mt-1">${state.dining.date}</div>
              <div class="text-sm text-gray-500 mt-1">Total: <span class="font-semibold text-gray-900">${total}</span> · Asistió: <span class="font-semibold text-gray-900">${ok}</span> · No asistió: <span class="font-semibold text-gray-900">${no}</span></div>
            </div>
            <div class="flex items-center gap-2">
              <button id="btnResetAttend" class="btn btn-ghost ring-soft"><i class="bi bi-arrow-counterclockwise"></i> Reset</button>
              <button id="btnAttendStats" class="btn btn-primary"><i class="bi bi-fingerprint"></i> Validar demo</button>
            </div>
          </div>

          <div class="mt-6 overflow-hidden rounded-2xl border border-black/10">
            <table class="table">
              <thead><tr><th>Alumno/a</th><th>Curso</th><th>Estado</th><th class="text-right">Marcar</th></tr></thead>
              <tbody>
                ${rows.map(({ a, c }) => {
                  const st = a.verified ? (a.attended ? badge("Asistió", "dark") : badge("No asistió", "light")) : badge("Pendiente", "light")
                  return `
                    <tr>
                      <td class="font-black">${c.name}</td>
                      <td>${c.course}</td>
                      <td>${st}<div class="text-xs text-gray-500 mt-1">${a.at ? new Date(a.at).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"}) : ""}</div></td>
                      <td class="text-right">
                        <div class="flex justify-end gap-2">
                          <button class="btn btn-primary" data-act="attendYes" data-id="${a.id}"><i class="bi bi-check2"></i> Asistió</button>
                          <button class="btn btn-ghost ring-soft" data-act="attendNo" data-id="${a.id}"><i class="bi bi-x-lg"></i></button>
                        </div>
                      </td>
                    </tr>
                  `
                }).join("")}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Total asistencias</div>
          <div class="text-4xl font-black mt-2">${ok}</div>
          <div class="text-sm text-gray-500 mt-2">Se confirma con huella digital (mock USB).</div>
          <div class="mt-6 p-4 rounded-2xl border border-black/10">
            <div class="font-black">Flujo</div>
            <div class="text-sm text-gray-500 mt-1">Marcar → Modal huella → Verificado → Asistencia registrada.</div>
          </div>
          <button id="btnGoFamilies" class="btn btn-primary w-full justify-center mt-6"><i class="bi bi-people"></i> Ir a Familias</button>
        </div>
      </div>
    `
    $("#btnGoFamilies").onclick = () => (route = "families", render())
    $("#btnResetAttend").onclick = () => {
      state.dining.attendance.forEach((a) => (a.attended = null, a.verified = false, a.at = null))
      save()
      render()
    }
    $("#btnAttendStats").onclick = async () => Swal.fire({ icon: "info", title: "Dispositivo USB", text: "Demo: lector conectado y listo (mock)." })

    const verifyFinger = async (childName) => {
      const r = await Swal.fire({
        title: "Validación por huella",
        html: `<div class="grid gap-3 text-left">
          <div class="p-4 rounded-2xl border border-black/10">
            <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Alumno/a</div>
            <div class="font-black mt-1">${childName}</div>
          </div>
          <div class="p-4 rounded-2xl bg-black text-white">
            <div class="flex items-center gap-2"><i class="bi bi-usb"></i><div class="font-black">Lector USB</div></div>
            <div class="text-white/70 text-sm mt-1">Apoyá el dedo en el sensor…</div>
          </div>
        </div>`,
        showCancelButton: true,
        confirmButtonText: "Simular lectura",
        cancelButtonText: "Cancelar",
      })
      if (!r.isConfirmed) return false
      const ok = Math.random() > 0.12
      if (!ok) await Swal.fire({ icon: "error", title: "Huella no válida", text: "No coincide con el alumno/a (mock)." })
      return ok
    }

    const markAttendance = async (id, attended) => {
      const row = state.dining.attendance.find((x) => x.id === id)
      const c = childById(row?.childId)
      if (!row || !c) return
      const ok = await verifyFinger(c.name)
      if (!ok) return
      row.attended = attended
      row.verified = true
      row.at = now()
      save()
      render()
      Swal.fire({ icon: "success", title: "Asistencia registrada", text: `${c.name}: ${attended ? "Asistió" : "No asistió"}` })
    }

    $$("[data-act]").forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.id
        const act = b.dataset.act
        if (act === "attendYes") markAttendance(id, true)
        if (act === "attendNo") markAttendance(id, false)
      }
    })
    return
  }

  if (route === "menu") {
    pageMeta("Menú", "Publicación, disponibilidad y ventana horaria")
    const m = state.menu
    el.innerHTML = `
      <div class="grid lg:grid-cols-3 gap-4">
        <div class="card border border-black/10 p-6 shadow-soft lg:col-span-2">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Menú del día</div>
              <div class="text-2xl font-black tracking-tight mt-1">${m.date}</div>
              <div class="text-sm text-gray-500 mt-1">Ventana: <span class="font-semibold text-gray-900">${m.window.from}–${m.window.to}</span></div>
            </div>
            <div class="flex items-center gap-2">
              <button id="btnTogglePublish" class="btn ${m.published ? "btn-primary" : "btn-ghost ring-soft"}">
                <i class="bi ${m.published ? "bi-eye-fill" : "bi-eye-slash"}"></i> ${m.published ? "Publicado" : "No publicado"}
              </button>
              <button id="btnClone" class="btn btn-ghost ring-soft"><i class="bi bi-files"></i> Clonar</button>
            </div>
          </div>

          <div class="mt-6 overflow-hidden rounded-2xl border border-black/10">
            <table class="table">
              <thead><tr><th>Item</th><th>Precio</th><th>Disp.</th><th>Operativo</th><th></th></tr></thead>
              <tbody>
                ${m.items.map((it) => `
                  <tr>
                    <td class="font-semibold">${it.name}</td>
                    <td>${money(it.price)}</td>
                    <td>${badge(it.available > 0 ? `${it.available}` : "Agotado", it.available > 0 ? "light" : "dark")}</td>
                    <td class="text-sm text-gray-600">${it.operational.map((o) => `${state.kitchen.stock[o.k]?.name || o.k}×${o.qty}`).join(" · ")}</td>
                    <td class="text-right">
                      <button class="btn btn-ghost ring-soft" data-action="toggleItem" data-id="${it.id}">
                        <i class="bi bi-arrow-left-right"></i> ${it.available > 0 ? "Agotar" : "Reactivar"}
                      </button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Acciones rápidas</div>
          <div class="mt-4 grid gap-2">
            <button id="btnNewItem" class="btn btn-primary justify-center"><i class="bi bi-plus-circle"></i> Agregar item</button>
            <button id="btnSetWindow" class="btn btn-ghost ring-soft justify-center"><i class="bi bi-clock"></i> Cambiar ventana</button>
            <button id="btnAudit" class="btn btn-ghost ring-soft justify-center"><i class="bi bi-shield-check"></i> Ver trazabilidad</button>
          </div>
          <div class="mt-6 p-4 rounded-2xl border border-black/10">
            <div class="font-black">Regla</div>
            <div class="text-sm text-gray-500 mt-1">Solo lo <span class="font-semibold text-gray-900">publicado</span> es visible para compra.</div>
          </div>
        </div>
      </div>
    `
    $("#btnTogglePublish").onclick = async () => {
      state.menu.published = !state.menu.published
      save()
      render()
    }
    $("#btnClone").onclick = async () => Swal.fire({ icon: "success", title: "Clonado", text: "Menú duplicado (mock)" })
    $("#btnNewItem").onclick = async () => {
      const { value } = await Swal.fire({
        title: "Nuevo item",
        html: `<div class="grid gap-2 text-left">
          <input id="nName" class="input" placeholder="Nombre" />
          <input id="nPrice" class="input" placeholder="Precio" inputmode="numeric" />
          <input id="nAvail" class="input" placeholder="Disponible" inputmode="numeric" />
        </div>`,
        focusConfirm: false,
        preConfirm: () => ({
          name: $("#nName").value.trim(),
          price: Number($("#nPrice").value),
          available: Number($("#nAvail").value),
        }),
        confirmButtonText: "Crear",
        showCancelButton: true,
      })
      if (!value?.name || !value.price || !Number.isFinite(value.available)) return
      state.menu.items.unshift({ id: `i${uid()}`, name: value.name, price: value.price, available: value.available, operational: [{ k: "agua", qty: 1 }] })
      save()
      render()
    }
    $("#btnSetWindow").onclick = async () => {
      const { value } = await Swal.fire({
        title: "Ventana horaria",
        html: `<div class="grid gap-2 text-left">
          <input id="wFrom" class="input" value="${state.menu.window.from}" />
          <input id="wTo" class="input" value="${state.menu.window.to}" />
        </div>`,
        preConfirm: () => ({ from: $("#wFrom").value.trim(), to: $("#wTo").value.trim() }),
        confirmButtonText: "Guardar",
        showCancelButton: true,
      })
      if (!value?.from || !value?.to) return
      state.menu.window = value
      save()
      render()
    }
    $("#btnAudit").onclick = async () => Swal.fire({ icon: "info", title: "Trazabilidad", text: "Eventos y cambios de menú (mock)" })
    $$('[data-action="toggleItem"]').forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.id
        const it = state.menu.items.find((x) => x.id === id)
        if (!it) return
        it.available = it.available > 0 ? 0 : 25
        save()
        render()
      }
    })
    return
  }

  if (route === "shop") {
    pageMeta("Compra", "Carrito, pago y seguimiento (mock alumno)")
    if (!state.menu.published) {
      el.innerHTML = `<div class="card border border-black/10 p-8 shadow-soft"><div class="text-xl font-black">Menú no publicado</div><div class="text-gray-500 mt-2">Publicá el menú para habilitar compra.</div></div>`
      return
    }

    const ap = activeParent()
    const children = ap?.children?.map(childById).filter(Boolean) || []
    const cartKey = "devfalls_cart"
    const cart = LS.get(cartKey, {})
    const items = state.menu.items.filter((x) => x.available > 0)
    const cartLines = Object.entries(cart).map(([id, qty]) => ({ id, qty, item: state.menu.items.find((m) => m.id === id) })).filter((x) => x.item)
    const total = cartLines.reduce((a, x) => a + x.item.price * x.qty, 0)

    el.innerHTML = `
      <div class="grid lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 card border border-black/10 p-6 shadow-soft">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Menú disponible</div>
              <div class="text-lg font-black mt-1">${state.menu.date}</div>
            </div>
            <div class="flex items-center gap-2">
              <div class="pill text-sm text-gray-600 flex items-center gap-2"><i class="bi bi-clock"></i> ${state.menu.window.from}–${state.menu.window.to}</div>
              <button id="btnPickChild" class="btn btn-ghost ring-soft"><i class="bi bi-person"></i> Elegir hijo/a</button>
            </div>
          </div>

          <div class="mt-4 p-4 rounded-2xl border border-black/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Padre/Madre</div>
              <div class="font-black">${ap?.name || "—"}</div>
              <div class="text-sm text-gray-500">Crédito: <span class="font-semibold text-gray-900">${money(ap?.credit || 0)}</span></div>
            </div>
            <div class="text-right">
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Hijo/a seleccionado</div>
              <div id="pickedChild" class="font-black">${children[0]?.name || "Sin hijos/as"}</div>
              <div class="text-sm text-gray-500">${children[0]?.course || ""}</div>
            </div>
          </div>

          <div class="mt-6 grid sm:grid-cols-2 gap-3">
            ${items.map((it) => `
              <div class="p-5 rounded-2xl border border-black/10 hover:shadow-soft transition">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <div class="font-black tracking-tight">${it.name}</div>
                    <div class="text-sm text-gray-500 mt-1">${it.operational.map((o) => `${state.kitchen.stock[o.k]?.name || o.k}×${o.qty}`).join(" · ")}</div>
                  </div>
                  <div class="text-right">
                    <div class="font-black">${money(it.price)}</div>
                    <div class="text-xs text-gray-500 mt-1">Disp: ${it.available}</div>
                  </div>
                </div>
                <div class="mt-4 flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <button class="btn btn-ghost ring-soft" data-act="dec" data-id="${it.id}"><i class="bi bi-dash"></i></button>
                    <div class="font-black w-8 text-center">${cart[it.id] || 0}</div>
                    <button class="btn btn-ghost ring-soft" data-act="inc" data-id="${it.id}"><i class="bi bi-plus"></i></button>
                  </div>
                  <button class="btn btn-primary" data-act="add" data-id="${it.id}"><i class="bi bi-cart-plus"></i> Agregar</button>
                </div>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Carrito</div>
              <div class="text-lg font-black mt-1">${money(total)}</div>
            </div>
            ${total > 0 ? badge("Listo para pagar", "dark") : badge("Vacío", "light")}
          </div>

          <div class="mt-4 overflow-hidden rounded-2xl border border-black/10">
            <table class="table">
              <thead><tr><th>Item</th><th>Cant.</th><th class="text-right">Subtotal</th></tr></thead>
              <tbody>
                ${cartLines.length ? cartLines.map((x) => `
                  <tr>
                    <td class="font-semibold">${x.item.name}</td>
                    <td>${x.qty}</td>
                    <td class="text-right">${money(x.item.price * x.qty)}</td>
                  </tr>
                `).join("") : `<tr><td colspan="3" class="text-gray-500">Agregá productos para crear una comanda.</td></tr>`}
              </tbody>
            </table>
          </div>

          <div class="mt-4 grid gap-2">
            <button id="btnPayMP" class="btn btn-primary justify-center ${total ? "" : "opacity-50 pointer-events-none"}"><i class="bi bi-credit-card"></i> Pagar (Mercado Pago)</button>
            <button id="btnPayCash" class="btn btn-ghost ring-soft justify-center ${total ? "" : "opacity-50 pointer-events-none"}"><i class="bi bi-cash-coin"></i> Pagar en caja</button>
            <button id="btnClearCart" class="btn btn-ghost ring-soft justify-center ${total ? "" : "opacity-50 pointer-events-none"}"><i class="bi bi-trash"></i> Vaciar</button>
          </div>

          <div class="mt-6 p-4 rounded-2xl border border-black/10">
            <div class="font-black">Regla</div>
            <div class="text-sm text-gray-500 mt-1">El consumo descuenta crédito del padre/madre activo. Si no alcanza, queda como <span class="font-semibold text-gray-900">moroso</span> (mock).</div>
          </div>
        </div>
      </div>
    `

    const pickedKey = "devfalls_picked_child"
    if (!LS.get(pickedKey, null) && children[0]) LS.set(pickedKey, children[0].id)
    const picked = childById(LS.get(pickedKey, children[0]?.id))
    if ($("#pickedChild")) $("#pickedChild").textContent = picked?.name || "Sin hijos/as"
    const setCart = (c) => (LS.set(cartKey, c), render())
    const mutate = (id, fn) => setCart({ ...cart, [id]: Math.max(0, fn(cart[id] || 0)) })

    $$("[data-act]").forEach((b) => {
      const id = b.dataset.id
      const act = b.dataset.act
      b.onclick = () => {
        if (act === "inc") mutate(id, (q) => q + 1)
        if (act === "dec") mutate(id, (q) => q - 1)
        if (act === "add") mutate(id, (q) => q + 1)
      }
    })

    $("#btnPickChild").onclick = async () => {
      const ap = activeParent()
      const children = ap?.children?.map(childById).filter(Boolean) || []
      if (!children.length) return Swal.fire({ icon: "info", title: "Sin hijos/as", text: "Registrá una familia para asociar hijos/as." })
      const opts = Object.fromEntries(children.map((c) => [c.id, `${c.name} · ${c.course}`]))
      const { value } = await Swal.fire({ title: "Elegir hijo/a", input: "select", inputOptions: opts, inputValue: LS.get(pickedKey, children[0].id), showCancelButton: true, confirmButtonText: "Elegir" })
      if (!value) return
      LS.set(pickedKey, value)
      render()
    }

    const createOrder = (paidMethod) => {
      const ap = activeParent()
      const child = childById(LS.get(pickedKey, ap?.children?.[0]))
      const lines = Object.entries(LS.get(cartKey, {})).map(([itemId, qty]) => ({ itemId, qty })).filter((x) => x.qty > 0)
      if (!lines.length) return null
      const id = `O-${uid()}`
      const total = lines.reduce((a, x) => a + (state.menu.items.find((m) => m.id === x.itemId)?.price || 0) * x.qty, 0)
      const spend = spendFromCredit(ap.id, total, { childId: child?.id, kind: "BUFFET", orderId: id })
      const order = {
        id,
        createdAt: now(),
        student: { name: child?.name || "Alumno Demo", course: child?.course || "—", dni: child?.dni || "00.000.000" },
        items: lines,
        total,
        payment: { method: paidMethod, at: now() },
        paid: true,
        accepted: false,
        status: Status.PAID,
        notes: "",
        parentId: ap.id,
        creditOk: spend.ok,
        events: [{ at: now(), type: "PAID", meta: { method: paidMethod } }],
      }
      state.orders.unshift(order)
      save()
      LS.set(cartKey, {})
      return { order, spend }
    }

    $("#btnPayMP").onclick = async () => {
      const r = createOrder("MP")
      if (!r) return
      if (!r.spend.ok) await Swal.fire({ icon: "warning", title: "Crédito insuficiente", text: `Comanda ${r.order.id} creada. Queda como moroso (mock).` })
      else await Swal.fire({ icon: "success", title: "Pago aprobado", text: `Comanda ${r.order.id} creada. Pendiente de aceptación.` })
      route = "orders"
      render()
    }
    $("#btnPayCash").onclick = async () => {
      const r = createOrder("Caja")
      if (!r) return
      if (!r.spend.ok) await Swal.fire({ icon: "warning", title: "Crédito insuficiente", text: `Comanda ${r.order.id} creada. Queda como moroso (mock).` })
      else await Swal.fire({ icon: "success", title: "Pago en caja", text: `Comanda ${r.order.id} creada. Pendiente de aceptación.` })
      route = "orders"
      render()
    }
    $("#btnClearCart").onclick = async () => setCart({})
    return
  }

  if (route === "orders") {
    pageMeta("Órdenes", "Bandeja operativa: aceptar / rechazar / cancelar con motivo")
    const rows = state.orders
    const statusPill = (s) => {
      const dark = [Status.REJECTED, Status.CANCELLED, Status.DELIVERED].includes(s)
      const light = [Status.PENDING_PAYMENT, Status.PAID, Status.ACCEPTED, Status.PREPARING, Status.READY_TO_ASSEMBLE, Status.ASSEMBLING, Status.READY].includes(s)
      return badge(s, dark ? "dark" : light ? "light" : "light")
    }

    el.innerHTML = `
      <div class="grid lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 card border border-black/10 p-6 shadow-soft">
          <div class="flex items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Bandeja</div>
              <div class="text-lg font-black mt-1">${rows.length} comandas</div>
            </div>
            <div class="flex flex-wrap gap-2">
              <button id="btnAcceptAll" class="btn btn-primary"><i class="bi bi-check2-circle"></i> Aceptar pagadas</button>
              <button id="btnCompute" class="btn btn-ghost ring-soft"><i class="bi bi-arrow-repeat"></i> Recalcular</button>
            </div>
          </div>

          <div class="mt-4 p-4 rounded-2xl border border-black/10 flex items-center justify-between">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Padre/Madre activo</div>
              <div class="font-black">${activeParent()?.name || "—"}</div>
            </div>
            <div class="text-right">
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Crédito</div>
              <div class="font-black">${money(activeParent()?.credit || 0)}</div>
            </div>
          </div>

          <div class="mt-6 overflow-hidden rounded-2xl border border-black/10">
            <table class="table">
              <thead><tr><th>Comanda</th><th>Alumno/a</th><th>Total</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                ${rows.length ? rows.map((o) => `
                  <tr>
                    <td class="font-black">${o.id}<div class="text-xs text-gray-500 mt-1">${new Date(o.createdAt).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"})}</div></td>
                    <td class="font-semibold">${o.student.name}<div class="text-xs text-gray-500 mt-1">${o.student.course}</div></td>
                    <td class="font-black">${money(o.total)}<div class="text-xs ${o.creditOk ? "text-gray-500" : "text-black"} mt-1">${o.creditOk ? o.payment.method : "Moroso"}</div></td>
                    <td>${statusPill(o.status)}</td>
                    <td class="text-right">
                      <div class="flex justify-end gap-2">
                        <button class="btn btn-ghost ring-soft" data-act="view" data-id="${o.id}"><i class="bi bi-eye"></i></button>
                        <button class="btn btn-primary ${o.paid && !o.accepted && ![Status.REJECTED,Status.CANCELLED].includes(o.status) ? "" : "opacity-50 pointer-events-none"}" data-act="accept" data-id="${o.id}">
                          <i class="bi bi-check2"></i> Aceptar
                        </button>
                        <button class="btn btn-ghost ring-soft ${![Status.REJECTED,Status.CANCELLED,Status.DELIVERED].includes(o.status) ? "" : "opacity-50 pointer-events-none"}" data-act="reject" data-id="${o.id}">
                          <i class="bi bi-x-circle"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                `).join("") : `<tr><td colspan="5" class="text-gray-500">No hay comandas. Crealas desde Compra.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Regla operativa</div>
          <div class="mt-2 text-lg font-black">Pagada + Aceptada</div>
          <div class="mt-1 text-sm text-gray-500">Solo entonces la cocina recibe “alimento operativo”.</div>
          <div class="mt-6 grid gap-3">
            <div class="kpi">
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Pendientes de aceptar</div>
              <div class="text-3xl font-black mt-2">${state.orders.filter((o) => o.paid && !o.accepted && ![Status.REJECTED,Status.CANCELLED].includes(o.status)).length}</div>
            </div>
            <div class="kpi">
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Morosos</div>
              <div class="text-3xl font-black mt-2">${state.orders.filter((o) => o.creditOk === false).length}</div>
            </div>
          </div>
        </div>
      </div>
    `

    $("#btnCompute").onclick = () => (computeArmable(), save(), render())
    $("#btnAcceptAll").onclick = async () => {
      const pending = state.orders.filter((o) => o.paid && !o.accepted && ![Status.REJECTED, Status.CANCELLED].includes(o.status))
      if (!pending.length) return Swal.fire({ icon: "info", title: "Nada para aceptar", text: "No hay comandas pagadas pendientes." })
      const { isConfirmed } = await Swal.fire({ icon: "question", title: "Aceptar", text: `Aceptar ${pending.length} comandas pagadas?`, showCancelButton: true, confirmButtonText: "Aceptar" })
      if (!isConfirmed) return
      pending.forEach((o) => {
        o.accepted = true
        o.status = Status.ACCEPTED
        o.events.push({ at: now(), type: "ACCEPTED" })
      })
      computeArmable()
      save()
      render()
    }

    const viewOrder = (o) => {
      const lines = o.items.map((x) => {
        const m = state.menu.items.find((i) => i.id === x.itemId)
        return `<div class="flex items-center justify-between gap-3"><div class="font-semibold">${m?.name || x.itemId}</div><div class="text-sm text-gray-500">×${x.qty}</div></div>`
      }).join("")
      const p = parentById(o.parentId)
      return Swal.fire({
        title: `Comanda ${o.id}`,
        html: `<div class="grid gap-3 text-left">
          <div class="p-4 rounded-2xl border border-black/10">
            <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Familia</div>
            <div class="font-black mt-1">${p?.name || "—"}</div>
            <div class="text-sm text-gray-500 mt-1">Crédito OK: <span class="font-semibold text-gray-900">${o.creditOk ? "Sí" : "No (moroso)"}</span></div>
          </div>
          <div class="p-4 rounded-2xl border border-black/10">
            <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Alumno/a</div>
            <div class="font-black mt-1">${o.student.name} · ${o.student.course}</div>
          </div>
          <div class="p-4 rounded-2xl border border-black/10">
            <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Items</div>
            <div class="mt-2 grid gap-2">${lines}</div>
          </div>
          <div class="flex items-center justify-between p-4 rounded-2xl bg-black text-white">
            <div class="text-white/70 text-sm">Total</div>
            <div class="text-xl font-black">${money(o.total)}</div>
          </div>
        </div>`,
        confirmButtonText: "Cerrar",
      })
    }

    const askReason = async (title) => {
      const { value } = await Swal.fire({
        title,
        input: "select",
        inputOptions: { "Sin stock": "Sin stock", "Ventana cerrada": "Ventana cerrada", "Error de comanda": "Error de comanda", "Otro": "Otro" },
        inputPlaceholder: "Elegí un motivo",
        showCancelButton: true,
        confirmButtonText: "Confirmar",
      })
      if (!value) return null
      if (value !== "Otro") return value
      const r = await Swal.fire({ title: "Motivo", input: "text", inputPlaceholder: "Escribí el motivo", showCancelButton: true, confirmButtonText: "Guardar" })
      return r.value?.trim() || null
    }

    $$("[data-act]").forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.id
        const act = b.dataset.act
        const o = state.orders.find((x) => x.id === id)
        if (!o) return
        if (act === "view") return viewOrder(o)
        if (act === "accept") {
          o.accepted = true
          o.status = Status.ACCEPTED
          o.events.push({ at: now(), type: "ACCEPTED" })
          computeArmable()
          save()
          return render()
        }
        if (act === "reject") {
          const reason = await askReason("Rechazar comanda")
          if (!reason) return
          o.status = Status.REJECTED
          o.events.push({ at: now(), type: "REJECTED", meta: { reason } })
          save()
          return render()
        }
      }
    })
    return
  }

  if (route === "kitchen") {
    pageMeta("Cocina", "Tabla dinámica por alimento operativo (total / parcial)")
    computeKitchenRequired()
    const rows = Object.entries(state.kitchen.stock).map(([k, v]) => ({ k, ...v }))
    el.innerHTML = `
      <div class="grid lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 card border border-black/10 p-6 shadow-soft">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Alimento operativo</div>
              <div class="text-lg font-black mt-1">Requerido vs producido</div>
            </div>
            <button id="btnRecalcKitchen" class="btn btn-ghost ring-soft"><i class="bi bi-arrow-repeat"></i> Recalcular</button>
          </div>

          <div class="mt-6 overflow-hidden rounded-2xl border border-black/10">
            <table class="table">
              <thead><tr><th>Alimento</th><th>Requerido</th><th>Hecho</th><th>Progreso</th><th></th></tr></thead>
              <tbody>
                ${rows.map((r) => {
                  const pct = r.required ? Math.min(100, Math.round((r.done / r.required) * 100)) : 0
                  return `
                    <tr>
                      <td class="font-black">${r.name}</td>
                      <td>${r.required}</td>
                      <td class="font-semibold">${r.done}</td>
                      <td>
                        <div class="w-full h-2 rounded-full bg-black/10 overflow-hidden">
                          <div class="h-2 bg-black" style="width:${pct}%"></div>
                        </div>
                        <div class="text-xs text-gray-500 mt-1">${pct}%</div>
                      </td>
                      <td class="text-right">
                        <div class="flex justify-end gap-2">
                          <button class="btn btn-ghost ring-soft" data-act="donePartial" data-k="${r.k}"><i class="bi bi-plus"></i></button>
                          <button class="btn btn-primary" data-act="doneAll" data-k="${r.k}"><i class="bi bi-check2"></i> Completar</button>
                          <button class="btn btn-ghost ring-soft" data-act="rejectReduce" data-k="${r.k}"><i class="bi bi-exclamation-triangle"></i></button>
                        </div>
                      </td>
                    </tr>
                  `
                }).join("")}
              </tbody>
            </table>
          </div>

          <div class="mt-6 p-4 rounded-2xl border border-black/10">
            <div class="font-black">Regla</div>
            <div class="text-sm text-gray-500 mt-1">Las comandas se vuelven <span class="font-semibold text-gray-900">armables</span> cuando los alimentos necesarios están listos.</div>
          </div>
        </div>

        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Impacto</div>
          <div class="mt-2 text-lg font-black">Armables</div>
          <div class="text-sm text-gray-500 mt-1">Recalcula disponibilidad para armado.</div>
          <div class="mt-6 grid gap-3">
            <div class="kpi">
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">En preparación</div>
              <div class="text-3xl font-black mt-2">${state.orders.filter((o) => o.status === Status.PREPARING).length}</div>
            </div>
            <div class="kpi">
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Armables</div>
              <div class="text-3xl font-black mt-2">${state.orders.filter((o) => o.status === Status.READY_TO_ASSEMBLE).length}</div>
            </div>
          </div>
          <button id="btnGoAssembly" class="btn btn-primary w-full justify-center mt-6"><i class="bi bi-box-seam"></i> Ir a Armado</button>
        </div>
      </div>
    `

    $("#btnRecalcKitchen").onclick = () => (computeArmable(), save(), render())
    $("#btnGoAssembly").onclick = () => (route = "assembly", render())

    const askQty = async (title) => {
      const r = await Swal.fire({ title, input: "number", inputAttributes: { min: "1" }, inputValue: 1, showCancelButton: true, confirmButtonText: "Aplicar" })
      const v = Number(r.value)
      return Number.isFinite(v) && v > 0 ? v : null
    }
    const askReason = async (title) => {
      const r = await Swal.fire({ title, input: "text", inputPlaceholder: "Motivo", showCancelButton: true, confirmButtonText: "Guardar" })
      return r.value?.trim() || null
    }

    $$("[data-act]").forEach((b) => {
      b.onclick = async () => {
        const k = b.dataset.k
        const act = b.dataset.act
        const s = state.kitchen.stock[k]
        if (!s) return
        if (act === "donePartial") {
          const q = await askQty(`Sumar hecho: ${s.name}`)
          if (!q) return
          s.done += q
        }
        if (act === "doneAll") {
          s.done = Math.max(s.done, s.required)
        }
        if (act === "rejectReduce") {
          const reason = await askReason(`Incidencia: ${s.name}`)
          if (!reason) return
          s.done = Math.max(0, s.done - 1)
          state.orders.filter((o) => [Status.PREPARING, Status.READY_TO_ASSEMBLE].includes(o.status)).slice(0, 1).forEach((o) => {
            o.status = Status.INCIDENT
            o.events.push({ at: now(), type: "KITCHEN_INCIDENT", meta: { food: k, reason } })
          })
        }
        computeArmable()
        save()
        render()
      }
    })
    return
  }

  if (route === "assembly") {
    pageMeta("Armado", "Tomar comanda armable, armar y marcar lista")
    computeArmable()
    const armables = state.orders.filter((o) => o.status === Status.READY_TO_ASSEMBLE)
    const taken = state.orders.filter((o) => o.status === Status.ASSEMBLING)

    el.innerHTML = `
      <div class="grid lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 card border border-black/10 p-6 shadow-soft">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Armables</div>
              <div class="text-lg font-black mt-1">${armables.length} listas para tomar</div>
            </div>
            <button id="btnRecalcAssembly" class="btn btn-ghost ring-soft"><i class="bi bi-arrow-repeat"></i> Recalcular</button>
          </div>

          <div class="mt-6 grid md:grid-cols-2 gap-3">
            ${armables.length ? armables.map((o) => `
              <div class="p-5 rounded-2xl border border-black/10 hover:shadow-soft transition">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <div class="font-black">${o.id}</div>
                    <div class="text-sm text-gray-500 mt-1">${o.student.name} · ${o.student.course}</div>
                  </div>
                  ${badge(o.status, "light")}
                </div>
                <div class="mt-4 text-sm text-gray-600">${o.items.map((x) => {
                  const m = state.menu.items.find((i) => i.id === x.itemId)
                  return `${m?.name || x.itemId}×${x.qty}`
                }).join(" · ")}</div>
                <div class="mt-4 flex gap-2">
                  <button class="btn btn-primary w-full justify-center" data-act="take" data-id="${o.id}"><i class="bi bi-hand-index-thumb"></i> Tomar</button>
                  <button class="btn btn-ghost ring-soft" data-act="issue" data-id="${o.id}"><i class="bi bi-exclamation-circle"></i></button>
                </div>
              </div>
            `).join("") : `<div class="text-gray-500">No hay comandas armables. Producí en Cocina y recalculá.</div>`}
          </div>
        </div>

        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">En armado</div>
          <div class="text-lg font-black mt-1">${taken.length}</div>
          <div class="mt-4 grid gap-3">
            ${taken.length ? taken.map((o) => `
              <div class="p-4 rounded-2xl border border-black/10">
                <div class="flex items-center justify-between">
                  <div>
                    <div class="font-black">${o.id}</div>
                    <div class="text-xs text-gray-500 mt-1">${o.student.course}</div>
                  </div>
                  ${badge("Tomada", "dark")}
                </div>
                <div class="mt-3 flex gap-2">
                  <button class="btn btn-primary w-full justify-center" data-act="ready" data-id="${o.id}"><i class="bi bi-check2"></i> Lista</button>
                  <button class="btn btn-ghost ring-soft" data-act="drop" data-id="${o.id}"><i class="bi bi-arrow-return-left"></i></button>
                </div>
              </div>
            `).join("") : `<div class="text-gray-500">Tomá una comanda para empezar.</div>`}
          </div>
          <button id="btnGoDelivery" class="btn btn-primary w-full justify-center mt-6"><i class="bi bi-person-check"></i> Ir a Entrega</button>
        </div>
      </div>
    `

    $("#btnRecalcAssembly").onclick = () => (computeArmable(), save(), render())
    $("#btnGoDelivery").onclick = () => (route = "delivery", render())

    const askReason = async (title) => {
      const r = await Swal.fire({ title, input: "text", inputPlaceholder: "Motivo", showCancelButton: true, confirmButtonText: "Guardar" })
      return r.value?.trim() || null
    }

    $$("[data-act]").forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.id
        const act = b.dataset.act
        const o = state.orders.find((x) => x.id === id)
        if (!o) return
        if (act === "take") {
          if (state.assembly.locks[id]) return Swal.fire({ icon: "info", title: "Tomada", text: "Ya está tomada por otro armador (mock)." })
          state.assembly.locks[id] = { by: session()?.user || "armado", at: now() }
          o.status = Status.ASSEMBLING
          o.events.push({ at: now(), type: "TAKEN_FOR_ASSEMBLY" })
        }
        if (act === "ready") {
          o.status = Status.READY
          o.events.push({ at: now(), type: "READY" })
          delete state.assembly.locks[id]
        }
        if (act === "drop") {
          o.status = Status.READY_TO_ASSEMBLE
          o.events.push({ at: now(), type: "DROPPED" })
          delete state.assembly.locks[id]
        }
        if (act === "issue") {
          const reason = await askReason("Incidencia de armado")
          if (!reason) return
          o.status = Status.INCIDENT
          o.events.push({ at: now(), type: "ASSEMBLY_INCIDENT", meta: { reason } })
        }
        save()
        render()
      }
    })
    return
  }

  if (route === "delivery") {
    pageMeta("Entrega", "Confirmar entrega / no entrega / devolución")
    const ready = state.orders.filter((o) => o.status === Status.READY)
    const delivered = state.orders.filter((o) => o.status === Status.DELIVERED).slice(0, 6)

    el.innerHTML = `
      <div class="grid lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 card border border-black/10 p-6 shadow-soft">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Listas para entregar</div>
              <div class="text-lg font-black mt-1">${ready.length}</div>
            </div>
            <button id="btnRecalcDelivery" class="btn btn-ghost ring-soft"><i class="bi bi-arrow-repeat"></i> Recalcular</button>
          </div>

          <div class="mt-6 grid md:grid-cols-2 gap-3">
            ${ready.length ? ready.map((o) => `
              <div class="p-5 rounded-2xl border border-black/10 hover:shadow-soft transition">
                <div class="flex items-start justify-between">
                  <div>
                    <div class="font-black">${o.id}</div>
                    <div class="text-sm text-gray-500 mt-1">${o.student.name} · ${o.student.course}</div>
                  </div>
                  ${badge("Lista", "dark")}
                </div>
                <div class="mt-4 flex gap-2">
                  <button class="btn btn-primary w-full justify-center" data-act="deliver" data-id="${o.id}"><i class="bi bi-check2-circle"></i> Entregada</button>
                  <button class="btn btn-ghost ring-soft" data-act="fail" data-id="${o.id}"><i class="bi bi-x-circle"></i></button>
                  <button class="btn btn-ghost ring-soft" data-act="return" data-id="${o.id}"><i class="bi bi-arrow-90deg-left"></i></button>
                </div>
              </div>
            `).join("") : `<div class="text-gray-500">No hay comandas listas. Pasá por Armado.</div>`}
          </div>
        </div>

        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Últimas entregas</div>
          <div class="mt-4 grid gap-3">
            ${delivered.length ? delivered.map((o) => `
              <div class="p-4 rounded-2xl border border-black/10">
                <div class="flex items-center justify-between">
                  <div>
                    <div class="font-black">${o.id}</div>
                    <div class="text-xs text-gray-500 mt-1">${new Date(o.events.at(-1)?.at || o.createdAt).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"})}</div>
                  </div>
                  ${badge("Entregada", "dark")}
                </div>
              </div>
            `).join("") : `<div class="text-gray-500">Todavía no hay entregas.</div>`}
          </div>

          <div class="mt-6 p-4 rounded-2xl border border-black/10">
            <div class="font-black">Motivos</div>
            <div class="text-sm text-gray-500 mt-1">No entregada / devolución se registra con motivo.</div>
          </div>

          <button id="btnGoMetrics" class="btn btn-primary w-full justify-center mt-6"><i class="bi bi-graph-up"></i> Ir a Métricas</button>
        </div>
      </div>
    `

    $("#btnRecalcDelivery").onclick = () => (save(), render())
    $("#btnGoMetrics").onclick = () => (route = "metrics", render())

    const askReason = async (title) => {
      const { value } = await Swal.fire({ title, input: "text", inputPlaceholder: "Motivo", showCancelButton: true, confirmButtonText: "Guardar" })
      return value?.trim() || null
    }

    $$("[data-act]").forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.id
        const act = b.dataset.act
        const o = state.orders.find((x) => x.id === id)
        if (!o) return
        if (act === "deliver") {
          o.status = Status.DELIVERED
          o.events.push({ at: now(), type: "DELIVERED" })
          state.delivery.history.unshift({ at: now(), orderId: id, type: "DELIVERED" })
        }
        if (act === "fail") {
          const reason = await askReason("No entregada")
          if (!reason) return
          o.status = Status.INCIDENT
          o.events.push({ at: now(), type: "NOT_DELIVERED", meta: { reason } })
          state.delivery.history.unshift({ at: now(), orderId: id, type: "NOT_DELIVERED", reason })
        }
        if (act === "return") {
          const reason = await askReason("Devolución")
          if (!reason) return
          o.status = Status.INCIDENT
          o.events.push({ at: now(), type: "RETURNED", meta: { reason } })
          state.delivery.history.unshift({ at: now(), orderId: id, type: "RETURNED", reason })
        }
        save()
        render()
      }
    })
    return
  }

  if (route === "metrics") {
    pageMeta("Métricas", "KPIs + gráficos + morosidad (hardcode)")
    const k = state.metrics.kpis
    const statuses = Object.values(Status)
    const countByStatus = Object.fromEntries(statuses.map((s) => [s, 0]))
    state.orders.forEach((o) => (countByStatus[o.status] = (countByStatus[o.status] || 0) + 1))
    const mor = state.orders.filter((o) => o.creditOk === false).length
    const morParents = new Set(state.orders.filter((o) => o.creditOk === false).map((o) => o.parentId)).size

    el.innerHTML = `
      <div class="grid lg:grid-cols-5 gap-4">
        <div class="kpi">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Prep (prom.)</div>
          <div class="text-3xl font-black mt-2">${k.avgPrepMin}<span class="text-base font-semibold text-gray-500 ml-1">min</span></div>
        </div>
        <div class="kpi">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Armado (prom.)</div>
          <div class="text-3xl font-black mt-2">${k.avgAssembleMin}<span class="text-base font-semibold text-gray-500 ml-1">min</span></div>
        </div>
        <div class="kpi">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Incidencias</div>
          <div class="text-3xl font-black mt-2">${k.incidentsRate}<span class="text-base font-semibold text-gray-500 ml-1">%</span></div>
        </div>
        <div class="kpi">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Throughput</div>
          <div class="text-3xl font-black mt-2">${k.throughput}<span class="text-base font-semibold text-gray-500 ml-1">/h</span></div>
        </div>
        <div class="kpi">
          <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Morosidad</div>
          <div class="text-3xl font-black mt-2">${mor}<span class="text-base font-semibold text-gray-500 ml-1">comandas</span></div>
          <div class="text-sm text-gray-500 mt-1">${morParents} familias</div>
        </div>
      </div>

      <div class="mt-4 grid lg:grid-cols-2 gap-4">
        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Comandas por estado</div>
              <div class="text-lg font-black mt-1">Estado de operación</div>
            </div>
            ${badge("Chart.js", "dark")}
          </div>
          <div class="mt-4"><canvas id="chartStatus" height="160"></canvas></div>
        </div>

        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Top productos</div>
              <div class="text-lg font-black mt-1">Demanda</div>
            </div>
            ${badge("Hardcode", "light")}
          </div>
          <div class="mt-4"><canvas id="chartTop" height="160"></canvas></div>
        </div>
      </div>

      <div class="mt-4 grid lg:grid-cols-2 gap-4">
        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Morosos</div>
              <div class="text-lg font-black mt-1">Familias con crédito insuficiente</div>
            </div>
            <button id="btnMorDemo" class="btn btn-ghost ring-soft"><i class="bi bi-exclamation-triangle"></i> Generar moroso</button>
          </div>
          <div class="mt-4 overflow-hidden rounded-2xl border border-black/10">
            <table class="table">
              <thead><tr><th>Familia</th><th>Crédito</th><th class="text-right">Eventos</th></tr></thead>
              <tbody>
                ${
                  (() => {
                    const byParent = new Map()
                    state.orders.filter((o) => o.creditOk === false).forEach((o) => byParent.set(o.parentId, (byParent.get(o.parentId) || 0) + 1))
                    const rows = [...byParent.entries()].map(([pid, c]) => ({ p: parentById(pid), c })).filter((x) => x.p)
                    return rows.length
                      ? rows.map(({ p, c }) => `
                          <tr>
                            <td class="font-black">${p.name}</td>
                            <td>${money(p.credit)}</td>
                            <td class="text-right">${badge(`${c}`, "dark")}</td>
                          </tr>
                        `).join("")
                      : `<tr><td colspan="3" class="text-gray-500">Sin morosos por ahora.</td></tr>`
                  })()
                }
              </tbody>
            </table>
          </div>
        </div>

        <div class="card border border-black/10 p-6 shadow-soft">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Historial</div>
              <div class="text-lg font-black mt-1">Entregas e incidencias</div>
            </div>
            <button id="btnExportMock" class="btn btn-ghost ring-soft"><i class="bi bi-download"></i> Export mock</button>
          </div>

          <div class="mt-4 overflow-hidden rounded-2xl border border-black/10">
            <table class="table">
              <thead><tr><th>Hora</th><th>Comanda</th><th>Evento</th><th>Detalle</th></tr></thead>
              <tbody>
                ${
                  [...state.delivery.history].slice(0, 10).map((h) => `
                    <tr>
                      <td>${new Date(h.at).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"})}</td>
                      <td class="font-black">${h.orderId}</td>
                      <td>${badge(h.type, h.type === "DELIVERED" ? "dark" : "light")}</td>
                      <td class="text-gray-600">${h.reason || "—"}</td>
                    </tr>
                  `).join("") || `<tr><td colspan="4" class="text-gray-500">Sin eventos todavía.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `

    const destroy = (k) => { try { charts[k]?.destroy?.() } catch {} charts[k] = null }
    destroy("status")
    destroy("top")

    const statusLabels = Object.keys(countByStatus)
    const statusVals = statusLabels.map((x) => countByStatus[x] || 0)
    charts.status = new Chart($("#chartStatus"), {
      type: "bar",
      data: { labels: statusLabels, datasets: [{ label: "Comandas", data: statusVals, borderWidth: 1 }] },
      options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
    })

    charts.top = new Chart($("#chartTop"), {
      type: "doughnut",
      data: { labels: state.metrics.charts.topItems.labels, datasets: [{ data: state.metrics.charts.topItems.values, borderWidth: 1 }] },
      options: { responsive: true, plugins: { legend: { position: "bottom" } } },
    })

    $("#btnExportMock").onclick = async () => Swal.fire({ icon: "success", title: "Export", text: "CSV/PDF export (mock)" })
    $("#btnMorDemo").onclick = async () => {
      const p = state.families.parents[Math.floor(Math.random() * state.families.parents.length)]
      const child = childById(p.children?.[0] || state.families.children[0]?.id)
      if (!p || !child) return
      const id = `O-${uid()}`
      const total = 45000
      const spend = spendFromCredit(p.id, total, { childId: child.id, kind: "BUFFET", orderId: id })
      const order = { id, createdAt: now(), student: { name: child.name, course: child.course, dni: child.dni }, items: [{ itemId: "i1", qty: 1 }], total, payment: { method: "MP", at: now() }, paid: true, accepted: false, status: Status.PAID, notes: "", parentId: p.id, creditOk: spend.ok, events: [{ at: now(), type: "PAID", meta: { method: "MP" } }] }
      state.orders.unshift(order)
      save()
      render()
      Swal.fire({ icon: "warning", title: "Morosidad generada", text: "Se creó una comanda con crédito insuficiente (mock)." })
    }
    return
  }

  pageMeta("Dashboard", "Elegí una sección del flujo")
  el.innerHTML = `
    <div class="card border border-black/10 p-10 shadow-soft">
      <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Devfalls Foodies</div>
      <div class="text-3xl font-black tracking-tight mt-2">Presentación del flujo operativo</div>
      <div class="text-gray-500 mt-3 max-w-2xl">Usá el sidebar para navegar: Menú, Familias, Comedor, Compra, Órdenes, Cocina, Armado, Entrega y Métricas.</div>
      <div class="mt-8 flex flex-wrap gap-2">
        <button class="btn btn-primary" id="btnGoMenu"><i class="bi bi-journal-text"></i> Ir a Menú</button>
        <button class="btn btn-ghost ring-soft" id="btnGoFamilies"><i class="bi bi-people"></i> Ir a Familias</button>
      </div>
    </div>
  `
  $("#btnGoMenu").onclick = () => (route = "menu", render())
  $("#btnGoFamilies").onclick = () => (route = "families", render())
}

const showApp = () => {
  $("#loginView").classList.add("hidden")
  $("#appView").classList.remove("hidden")
  $("#roleBadge").textContent = `${roleLabel()} · demo`
  render()
}

const showLogin = () => {
  $("#appView").classList.add("hidden")
  $("#loginView").classList.remove("hidden")
}

const seedOrders = () => {
  if (state.orders.length) return
  const ap = activeParent()
  const mk = (method, accept = false, creditOk = true) => {
    const child = childById(ap?.children?.[0] || state.families.children[0]?.id)
    const id = `O-${uid()}`
    const items = [
      { itemId: "i1", qty: 1 + (Math.random() > 0.7 ? 1 : 0) },
      { itemId: "i3", qty: Math.random() > 0.5 ? 1 : 0 },
      { itemId: "i4", qty: 1 },
    ].filter((x) => x.qty > 0)
    const total = items.reduce((a, x) => a + (state.menu.items.find((m) => m.id === x.itemId)?.price || 0) * x.qty, 0)
    if (creditOk) spendFromCredit(ap.id, total, { childId: child?.id, kind: "BUFFET", orderId: id })
    else spendFromCredit(ap.id, ap.credit + total + 1, { childId: child?.id, kind: "BUFFET", orderId: id })
    const o = {
      id,
      createdAt: now(),
      student: { name: child?.name || `Alumno ${id.slice(-3)}`, course: child?.course || "—", dni: child?.dni || "00.000.000" },
      items,
      total,
      payment: { method, at: now() },
      paid: true,
      accepted: accept,
      status: accept ? Status.ACCEPTED : Status.PAID,
      parentId: ap.id,
      creditOk,
      events: [{ at: now(), type: "PAID", meta: { method } }, ...(accept ? [{ at: now(), type: "ACCEPTED" }] : [])],
    }
    return o
  }
  state.orders = [mk("MP", true, true), mk("Caja", true, true), mk("MP", false, false)]
  computeArmable()
  ensureAttendance()
  save()
}

const resetAll = () => {
  LS.set(STATE_KEY, seedState())
  Object.assign(state, LS.get(STATE_KEY, seedState()))
  save()
}

const simulateFlow = async () => {
  seedOrders()
  const pick = (pred) => state.orders.find(pred)
  const step = async (t, fn) => {
    await Swal.fire({ icon: "info", title: t, timer: 700, showConfirmButton: false })
    fn()
    save()
    stats()
    render()
  }

  await step("Aceptando pagadas…", () => state.orders.filter((o) => o.paid && !o.accepted).forEach((o) => (o.accepted = true, o.status = Status.ACCEPTED, o.events.push({ at: now(), type: "ACCEPTED" }))))
  await step("Calculando cocina…", () => (computeKitchenRequired(), null))
  await step("Produciendo alimentos…", () => Object.values(state.kitchen.stock).forEach((f) => (f.done = Math.max(f.done, f.required))))
  await step("Generando armables…", () => computeArmable())
  await step("Tomando comanda…", () => {
    const o = pick((x) => x.status === Status.READY_TO_ASSEMBLE)
    if (!o) return
    state.assembly.locks[o.id] = { by: session()?.user || "armado", at: now() }
    o.status = Status.ASSEMBLING
    o.events.push({ at: now(), type: "TAKEN_FOR_ASSEMBLY" })
  })
  await step("Marcando lista…", () => {
    const o = pick((x) => x.status === Status.ASSEMBLING)
    if (!o) return
    o.status = Status.READY
    o.events.push({ at: now(), type: "READY" })
    delete state.assembly.locks[o.id]
  })
  await step("Entregando…", () => {
    const o = pick((x) => x.status === Status.READY)
    if (!o) return
    o.status = Status.DELIVERED
    o.events.push({ at: now(), type: "DELIVERED" })
    state.delivery.history.unshift({ at: now(), orderId: o.id, type: "DELIVERED" })
  })
  await Swal.fire({ icon: "success", title: "Flujo completo", text: "Menú → Crédito → Compra → Aceptación → Cocina → Armado → Entrega → Métricas" })
  route = "metrics"
  render()
}

const bindShell = () => {
  $$("[data-route]").forEach((b) => (b.onclick = () => (route = b.dataset.route, render())))
  $("#btnLogout").onclick = () => (clearSession(), showLogin())
  $("#btnSeed").onclick = () => (seedOrders(), render())
  $("#btnReset").onclick = async () => {
    const { isConfirmed } = await Swal.fire({ icon: "warning", title: "Reset", text: "Borrar datos mock?", showCancelButton: true, confirmButtonText: "Reset" })
    if (!isConfirmed) return
    resetAll()
    render()
  }
  $("#btnQuickFlow").onclick = () => simulateFlow()
}

const init = () => {
  bindShell()
  const s = session()
  if (s) return showApp()

  $("#btnLogin").onclick = async () => {
    const u = $("#loginUser").value
    const p = $("#loginPass").value
    const s = auth.login(u, p)
    setSession(s)
    showApp()
    Swal.fire({ icon: "success", title: "Bienvenido", text: `Devfalls Foodies · demo` })
  }

  $("#btnGoRegister").onclick = async () => {
    await registerParentFlow()
    setSession(auth.login("demo", "demo"))
    showApp()
  }
}

init()