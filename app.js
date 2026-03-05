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
  login: (u, p) => {
    const roles = ["admin", "caja", "cocina", "armado"]
    if (!roles.includes((u || "").trim())) return null
    if ((p || "").trim() !== "devfalls") return null
    return { user: u.trim(), role: u.trim(), at: now() }
  },
}

const routes = ["menu", "shop", "orders", "kitchen", "assembly", "delivery", "metrics"]
let route = "menu"
let charts = {}

const badge = (t, variant = "light") => `<span class="badge badge-${variant}">${t}</span>`
const money = (n) => `$ ${fmt(n)}`
const roleLabel = (r) => ({ admin: "Administrador", caja: "Caja / Buffet", cocina: "Cocina", armado: "Armado" }[r] || r)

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
  const total = state.orders.length
  const paid = state.orders.filter((o) => o.paid).length
  const accepted = state.orders.filter((o) => o.accepted).length
  const armable = state.orders.filter((o) => o.status === Status.READY_TO_ASSEMBLE).length
  $("#statOrders").textContent = total
  $("#statPaid").textContent = paid
  $("#statAccepted").textContent = accepted
  $("#statArmable").textContent = armable
}

const navSetActive = () => {
  $$("[data-route]").forEach((b) => b.classList.remove("active-nav"))
  $(`[data-route="${route}"]`)?.classList.add("active-nav")
}

const pageMeta = (t, s) => {
  $("#pageTitle").textContent = t
  $("#pageSubtitle").textContent = s
}

const render = () => {
  navSetActive()
  stats()
  const el = $("#content")
  if (!el) return
  const role = session()?.role || "admin"
  const lock = (only) => only.includes(role)
  const deny = (msg) => `<div class="card border border-black/10 p-8 shadow-soft"><div class="text-xl font-black">Acceso restringido</div><div class="text-gray-500 mt-2">${msg}</div></div>`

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
      if (!lock(["admin", "caja"])) return Swal.fire({ icon: "info", title: "Sin permisos", text: "Solo admin/caja" })
      state.menu.published = !state.menu.published
      save()
      render()
    }
    $("#btnClone").onclick = async () => Swal.fire({ icon: "success", title: "Clonado", text: "Menú duplicado (mock)" })
    $("#btnNewItem").onclick = async () => {
      if (!lock(["admin"])) return Swal.fire({ icon: "info", title: "Sin permisos", text: "Solo admin" })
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
      if (!lock(["admin", "caja"])) return Swal.fire({ icon: "info", title: "Sin permisos", text: "Solo admin/caja" })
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
        if (!lock(["admin", "caja"])) return Swal.fire({ icon: "info", title: "Sin permisos", text: "Solo admin/caja" })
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
            <div class="pill text-sm text-gray-600 flex items-center gap-2"><i class="bi bi-clock"></i> ${state.menu.window.from}–${state.menu.window.to}</div>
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
            <div class="text-sm text-gray-500 mt-1">Pago no implica producción. Se requiere <span class="font-semibold text-gray-900">Aceptación</span>.</div>
          </div>
        </div>
      </div>
    `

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

    const createOrder = (paidMethod) => {
      const lines = Object.entries(LS.get(cartKey, {})).map(([itemId, qty]) => ({ itemId, qty })).filter((x) => x.qty > 0)
      if (!lines.length) return null
      const id = `O-${uid()}`
      const total = lines.reduce((a, x) => a + (state.menu.items.find((m) => m.id === x.itemId)?.price || 0) * x.qty, 0)
      const order = {
        id,
        createdAt: now(),
        student: { name: "Alumno Demo", course: "5°B", dni: "00.000.000" },
        items: lines,
        total,
        payment: { method: paidMethod, at: now() },
        paid: true,
        accepted: false,
        status: Status.PAID,
        notes: "",
        events: [{ at: now(), type: "PAID", meta: { method: paidMethod } }],
      }
      state.orders.unshift(order)
      save()
      LS.set(cartKey, {})
      return order
    }

    $("#btnPayMP").onclick = async () => {
      const o = createOrder("MP")
      if (!o) return
      await Swal.fire({ icon: "success", title: "Pago aprobado", text: `Comanda ${o.id} creada. Pendiente de aceptación.` })
      route = "orders"
      render()
    }
    $("#btnPayCash").onclick = async () => {
      const o = createOrder("Caja")
      if (!o) return
      await Swal.fire({ icon: "success", title: "Pago en caja", text: `Comanda ${o.id} creada. Pendiente de aceptación.` })
      route = "orders"
      render()
    }
    $("#btnClearCart").onclick = async () => setCart({})
    return
  }

  if (route === "orders") {
    pageMeta("Órdenes", "Bandeja operativa: aceptar / rechazar / cancelar con motivo")
    if (!lock(["admin", "caja"])) {
      el.innerHTML = deny("Esta sección es para Caja/Buffet o Admin.")
      return
    }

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

          <div class="mt-6 overflow-hidden rounded-2xl border border-black/10">
            <table class="table">
              <thead><tr><th>Comanda</th><th>Alumno</th><th>Total</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                ${rows.length ? rows.map((o) => `
                  <tr>
                    <td class="font-black">${o.id}<div class="text-xs text-gray-500 mt-1">${new Date(o.createdAt).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"})}</div></td>
                    <td class="font-semibold">${o.student.name}<div class="text-xs text-gray-500 mt-1">${o.student.course}</div></td>
                    <td class="font-black">${money(o.total)}<div class="text-xs text-gray-500 mt-1">${o.payment.method}</div></td>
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
              <div class="text-xs font-bold tracking-widest uppercase text-gray-500">En preparación / armables</div>
              <div class="text-3xl font-black mt-2">${state.orders.filter((o) => [Status.PREPARING, Status.READY_TO_ASSEMBLE].includes(o.status)).length}</div>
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
      return Swal.fire({
        title: `Comanda ${o.id}`,
        html: `<div class="grid gap-3 text-left">
          <div class="p-4 rounded-2xl border border-black/10">
            <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Alumno</div>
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
        inputOptions: {
          "Sin stock": "Sin stock",
          "Ventana cerrada": "Ventana cerrada",
          "Error de comanda": "Error de comanda",
          "Otro": "Otro",
        },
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
    if (!lock(["admin", "cocina"])) {
      el.innerHTML = deny("Esta sección es para Cocina o Admin.")
      return
    }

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
    if (!lock(["admin", "armado"])) {
      el.innerHTML = deny("Esta sección es para Armado o Admin.")
      return
    }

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
    if (!lock(["admin", "caja", "armado"])) {
      el.innerHTML = deny("Entrega disponible para Caja/Armado/Admin.")
      return
    }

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
    pageMeta("Métricas", "KPIs + gráficos (hardcode)")
    const k = state.metrics.kpis
    const statuses = Object.values(Status)
    const countByStatus = Object.fromEntries(statuses.map((s) => [s, 0]))
    state.orders.forEach((o) => (countByStatus[o.status] = (countByStatus[o.status] || 0) + 1))

    el.innerHTML = `
      <div class="grid lg:grid-cols-4 gap-4">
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

      <div class="mt-4 card border border-black/10 p-6 shadow-soft">
        <div class="flex items-center justify-between">
          <div>
            <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Historial</div>
            <div class="text-lg font-black mt-1">Incidencias y entregas (últimas)</div>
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
    return
  }

  pageMeta("Dashboard", "Elegí una sección del flujo")
  el.innerHTML = `
    <div class="card border border-black/10 p-10 shadow-soft">
      <div class="text-xs font-bold tracking-widest uppercase text-gray-500">Devfalls Foodies</div>
      <div class="text-3xl font-black tracking-tight mt-2">Presentación del flujo operativo</div>
      <div class="text-gray-500 mt-3 max-w-2xl">Usá el sidebar para navegar: Menú, Compra, Órdenes, Cocina, Armado, Entrega y Métricas. Podés poblar datos o simular el flujo completo.</div>
      <div class="mt-8 flex flex-wrap gap-2">
        <button class="btn btn-primary" id="btnGoMenu"><i class="bi bi-journal-text"></i> Ir a Menú</button>
        <button class="btn btn-ghost ring-soft" id="btnGoShop"><i class="bi bi-bag-check"></i> Ir a Compra</button>
      </div>
    </div>
  `
  $("#btnGoMenu").onclick = () => (route = "menu", render())
  $("#btnGoShop").onclick = () => (route = "shop", render())
}

const showApp = () => {
  $("#loginView").classList.add("hidden")
  $("#appView").classList.remove("hidden")
  $("#roleBadge").textContent = `${roleLabel(session()?.role || "")} · demo`
  render()
}

const showLogin = () => {
  $("#appView").classList.add("hidden")
  $("#loginView").classList.remove("hidden")
}

const seedOrders = () => {
  if (state.orders.length) return
  const mk = (method, accept = false) => {
    const id = `O-${uid()}`
    const items = [
      { itemId: "i1", qty: 1 + (Math.random() > 0.7 ? 1 : 0) },
      { itemId: "i3", qty: Math.random() > 0.5 ? 1 : 0 },
      { itemId: "i4", qty: 1 },
    ].filter((x) => x.qty > 0)
    const total = items.reduce((a, x) => a + (state.menu.items.find((m) => m.id === x.itemId)?.price || 0) * x.qty, 0)
    const o = {
      id,
      createdAt: now(),
      student: { name: `Alumno ${id.slice(-3)}`, course: ["3°A", "4°B", "5°B", "2°C"][Math.floor(Math.random() * 4)], dni: "00.000.000" },
      items,
      total,
      payment: { method, at: now() },
      paid: true,
      accepted: accept,
      status: accept ? Status.ACCEPTED : Status.PAID,
      events: [{ at: now(), type: "PAID", meta: { method } }, ...(accept ? [{ at: now(), type: "ACCEPTED" }] : [])],
    }
    return o
  }
  state.orders = [mk("MP", true), mk("Caja", true), mk("MP", false)]
  computeArmable()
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
  await Swal.fire({ icon: "success", title: "Flujo completo", text: "Menú → Pago → Aceptación → Cocina → Armado → Entrega → Métricas" })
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
    if (!s) return Swal.fire({ icon: "error", title: "Login inválido", text: "Roles: admin/caja/cocina/armado · Password: devfalls" })
    setSession(s)
    showApp()
    Swal.fire({ icon: "success", title: "Bienvenido", text: `${roleLabel(s.role)} · Devfalls Foodies` })
  }
}

init()