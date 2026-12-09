const app = document.getElementById("app");
const toast = document.getElementById("toast");

function escapeHtml(value) {
	return String(value ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#039;");
}

function topbar() {
	return `
    <nav class="topbar">
      <a class="brand" href="/" aria-label="Ir al inicio">
        <span class="brand-mark" aria-hidden="true"><span></span></span>
        <span>Amigo Invisible</span>
      </a>
      <a class="button small secondary" href="/">Crear sorteo</a>
    </nav>`;
}

function shell(content) {
	app.innerHTML = `${topbar()}${content}<p class="footer-note">Hecho para sorteos simples, privados y sin cuentas. Guardá bien los links: son la llave de acceso.</p>`;
}

function showToast(message) {
	toast.textContent = message;
	toast.classList.add("visible");
	clearTimeout(showToast.timer);
	showToast.timer = setTimeout(() => toast.classList.remove("visible"), 2200);
}

async function copyText(text) {
	try {
		await navigator.clipboard.writeText(text);
		showToast("Copiado al portapapeles");
	} catch {
		const input = document.createElement("textarea");
		input.value = text;
		document.body.appendChild(input);
		input.select();
		document.execCommand("copy");
		input.remove();
		showToast("Copiado al portapapeles");
	}
}

document.addEventListener("click", (event) => {
	const button = event.target.closest("[data-copy]");
	if (!button) return;
	void copyText(button.getAttribute("data-copy"));
});

async function api(path, options = {}) {
	const response = await fetch(path, {
		...options,
		headers: {
			"content-type": "application/json",
			...options.headers,
		},
	});
	const data = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(data.error || "No se pudo completar la solicitud.");
	return data;
}

function formatDate(value) {
	if (!value) return "Sin fecha límite";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "Sin fecha límite";
	return new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function displayCurrency(currency) {
	const value = (currency || "$").trim();
	return value.length <= 4 && !/\d/.test(value) ? value : "$";
}

function formatMoney(currency, value) {
	const amount = new Intl.NumberFormat("es-AR", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(value);
	return `${displayCurrency(currency)}${amount}`;
}

function parsePriceInput(raw, field) {
	const original = raw.trim().replace(/\s+/g, "");
	if (!original) return null;
	if (!/^[0-9.,]+$/.test(original) || (original.match(/,/g) || []).length > 1) {
		throw new Error(`${field} debe tener formato de precio, por ejemplo 2.000,00.`);
	}
	let normalized = original;
	if (normalized.includes(",")) {
		normalized = normalized.replace(/\./g, "").replace(",", ".");
	} else {
		const parts = normalized.split(".");
		if (parts.length > 1 && parts.slice(1).every((part) => part.length === 3)) {
			normalized = parts.join("");
		}
	}
	const value = Number(normalized);
	if (!Number.isFinite(value) || value < 0 || value > 100000000) {
		throw new Error(`${field} debe ser un precio válido.`);
	}
	return Math.round(value * 100) / 100;
}

function formatPriceTyping(raw) {
	let value = raw.trim().replace(/\s+/g, "");
	const compact = value.replace(/[^\d,]/g, "");
	const commaIndex = compact.indexOf(",");
	const hasDecimals = commaIndex !== -1;
	let integer = hasDecimals ? compact.slice(0, commaIndex) : compact;
	integer = integer.replace(/^0+(?=\d)/, "");
	const decimals = hasDecimals
		? compact
				.slice(commaIndex + 1)
				.replace(/,/g, "")
				.slice(0, 2)
		: null;
	if (!integer && !hasDecimals) return "";
	const groupedInteger = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".") || (hasDecimals ? "0" : "");
	return hasDecimals ? `${groupedInteger},${decimals}` : groupedInteger;
}

function attachPriceMask(id) {
	const input = document.getElementById(id);
	input.addEventListener("input", () => {
		const cursor = input.selectionStart ?? input.value.length;
		const significantBefore = input.value.slice(0, cursor).replace(/[^\d,]/g, "").length;
		const formatted = formatPriceTyping(input.value);
		if (input.value === formatted) return;
		input.value = formatted;
		let position = 0;
		let significant = 0;
		while (position < formatted.length && significant < significantBefore) {
			if (/[\d,]/.test(formatted[position])) significant += 1;
			position += 1;
		}
		input.setSelectionRange(position, position);
	});
}

function priceInputValue(value) {
	if (value === null || value === undefined) return "";
	return new Intl.NumberFormat("es-AR", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(value);
}

function formatPrice(event) {
	const currency = event.currency || "$";
	const min = event.minPrice ?? event.min_price;
	const max = event.maxPrice ?? event.max_price;
	if (min == null && max == null) return "Precio libre";
	if (min != null && max != null)
		return `${formatMoney(currency, min)} a ${formatMoney(currency, max)}`;
	if (min != null) return `Desde ${formatMoney(currency, min)}`;
	return `Hasta ${formatMoney(currency, max)}`;
}

function inviteTemplate(event) {
	const title = event.title?.trim();
	const lines = [
		`¡Hola! Te invito a ${title ? `el amigo invisible "${title}"` : "este amigo invisible"}.`,
	];
	const price = formatPrice(event);
	if (price !== "Precio libre") lines.push(`Presupuesto: ${price}.`);
	if (event.deadline) lines.push(`Fecha límite: ${formatDate(event.deadline)}.`);
	lines.push("", "Entrá a este link, elegí tu nombre y dejá tus sugerencias: {link}");
	return lines.join("\n");
}

function messageWithLink(message, inviteUrl) {
	const base = (message || "").trim();
	if (!base) return inviteUrl;
	const replaced = base.replaceAll("{link}", inviteUrl);
	return replaced.includes(inviteUrl) ? replaced : `${replaced}\n\n${inviteUrl}`;
}

function whatsappShareUrl(message) {
	return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

function parseExclusionLines(value) {
	return value
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => {
			const parts = line.split(",").map((part) => part.trim());
			if (parts.length !== 2 || !parts[0] || !parts[1]) {
				throw new Error(
					"Cada exclusión tiene que ser una pareja por línea separada por coma, por ejemplo: Ana, Bruno.",
				);
			}
			return { a: parts[0], b: parts[1] };
		});
}

function deadlineLabel(event) {
	if (!event.deadline) return "Sin fecha límite";
	const date = new Date(event.deadline);
	const diff = date.getTime() - Date.now();
	if (diff <= 0) return `Cerró el ${formatDate(event.deadline)}`;
	const days = Math.floor(diff / 86400000);
	const hours = Math.ceil((diff % 86400000) / 3600000);
	if (days > 0) return `Cierra en ${days} día${days === 1 ? "" : "s"} y ${hours} h`;
	return `Cierra en ${Math.max(1, Math.ceil(diff / 3600000))} h`;
}

function renderError(message) {
	shell(`
    <section class="card" style="max-width:680px;margin:70px auto 0">
      <h1 class="card-title">No pudimos abrir eso</h1>
      <div class="error-box">${escapeHtml(message)}</div>
      <div class="actions"><a class="button" href="/">Volver al inicio</a></div>
    </section>`);
}

function renderHome() {
	shell(`
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">Sorteo privado y simple</p>
        <h1>Tu amigo <span>invisible</span></h1>
        <p class="lead">Creá la lista, definí exclusiones y compartí un solo link. Cada persona elige su nombre, deja sus deseos y descubre a quién le toca regalar sin que el organizador pueda espiar el sorteo.</p>
        <div class="feature-list">
          <div class="feature">Sin cuentas ni contraseñas: cada acceso queda protegido por un link único.</div>
          <div class="feature">El panel muestra quién ya entró y sus listas, pero nunca las asignaciones.</div>
          <div class="feature">Exclusiones, presupuesto opcional y fecha límite en una sola pantalla.</div>
        </div>
      </div>

      <section class="card">
        <h2 class="card-title">Crear un sorteo</h2>
        <p class="card-subtitle">Completá los datos y vas a recibir dos links: uno privado para organizar y otro para invitar.</p>
        <form id="create-form" class="form-grid" novalidate>
          <div class="field">
            <label for="title">Nombre del sorteo</label>
            <input id="title" name="title" maxlength="120" required placeholder="Navidad 2026, Familia, Oficina...">
          </div>

          <div class="field">
            <label for="names">Participantes</label>
            <textarea id="names" name="names" required placeholder="Un nombre por línea&#10;Ana&#10;Bruno&#10;Carla&#10;Diego"></textarea>
            <span class="hint">Mínimo 2, máximo 80. Los nombres repetidos no se permiten.</span>
          </div>

          <div class="exclusion-box">
            <div class="exclusion-head">
              <div>
                <span class="label">Exclusiones</span>
                <div class="hint">Las dos personas de cada fila no pueden regalarse entre sí.</div>
              </div>
              <button class="button small secondary" type="button" id="add-exclusion">Agregar</button>
            </div>
            <div id="exclusions"></div>
          </div>

          <div class="field">
            <label for="deadline">Fecha límite</label>
            <input id="deadline" name="deadline" type="datetime-local">
          </div>

          <div class="form-row">
            <div class="field">
              <label for="min-price">Precio mínimo <span class="hint">(opcional)</span></label>
              <input id="min-price" name="minPrice" type="text" inputmode="decimal" placeholder="2.000,00">
            </div>
            <div class="field">
              <label for="max-price">Precio máximo <span class="hint">(opcional)</span></label>
              <input id="max-price" name="maxPrice" type="text" inputmode="decimal" placeholder="15.000,00">
            </div>
          </div>

          <div class="field">
            <label for="invite-message">Mensaje para compartir</label>
            <textarea id="invite-message" maxlength="1500"></textarea>
            <span class="hint">Se completa solo con los datos del sorteo. Podés modificarlo; usá {link} donde quieras que aparezca la invitación.</span>
          </div>

          <div id="form-error"></div>
          <div class="actions">
            <button class="button" type="submit">Sortear y crear links</button>
          </div>
        </form>
      </section>
    </section>`);

	const namesInput = document.getElementById("names");
	const exclusions = document.getElementById("exclusions");
	const messageInput = document.getElementById("invite-message");
	let messageEdited = false;

	function quietPrice(id, label) {
		try {
			return parsePriceInput(document.getElementById(id).value, label);
		} catch {
			return null;
		}
	}

	function currentInviteTemplate() {
		return inviteTemplate({
			title: document.getElementById("title").value,
			currency: "$",
			minPrice: quietPrice("min-price", "El precio mínimo"),
			maxPrice: quietPrice("max-price", "El precio máximo"),
			deadline: document.getElementById("deadline").value,
		});
	}

	function refreshInviteMessage() {
		if (!messageEdited) messageInput.value = currentInviteTemplate();
	}

	messageInput.addEventListener("input", () => {
		messageEdited = true;
	});
	attachPriceMask("min-price");
	attachPriceMask("max-price");
	for (const id of ["title", "deadline", "min-price", "max-price"]) {
		document.getElementById(id).addEventListener("input", refreshInviteMessage);
		document.getElementById(id).addEventListener("change", refreshInviteMessage);
	}
	refreshInviteMessage();

	function names() {
		return namesInput.value
			.split("\n")
			.map((name) => name.trim())
			.filter(Boolean);
	}

	function optionsFor(select, current) {
		const list = names();
		select.innerHTML = `<option value="">Elegí un nombre</option>${list.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("")}`;
		if (list.includes(current)) select.value = current;
	}

	function refreshOptions() {
		exclusions.querySelectorAll(".exclusion-row").forEach((row) => {
			const a = row.querySelector(".exclusion-a");
			const b = row.querySelector(".exclusion-b");
			optionsFor(a, a.value);
			optionsFor(b, b.value);
		});
	}

	function addExclusion() {
		const row = document.createElement("div");
		row.className = "exclusion-row";
		row.innerHTML = `
      <select class="exclusion-a" aria-label="Primera persona"></select>
      <span class="vs">y</span>
      <select class="exclusion-b" aria-label="Segunda persona"></select>
      <button class="button small ghost" type="button" aria-label="Quitar exclusión">Quitar</button>`;
		row.querySelector("button").addEventListener("click", () => row.remove());
		exclusions.appendChild(row);
		refreshOptions();
	}

	document.getElementById("add-exclusion").addEventListener("click", addExclusion);
	namesInput.addEventListener("input", refreshOptions);
	addExclusion();

	document.getElementById("create-form").addEventListener("submit", async (event) => {
		event.preventDefault();
		const form = event.currentTarget;
		const errorBox = document.getElementById("form-error");
		errorBox.innerHTML = "";
		const submit = form.querySelector("button[type=submit]");
		submit.disabled = true;
		submit.textContent = "Sorteando...";
		try {
			if (!document.getElementById("title").value.trim()) {
				throw new Error("Completá el nombre del sorteo.");
			}
			if (names().length < 2) {
				throw new Error("Agregá al menos dos participantes, uno por línea.");
			}
			const exclusionValues = [...exclusions.querySelectorAll(".exclusion-row")]
				.map((row) => ({
					a: row.querySelector(".exclusion-a").value,
					b: row.querySelector(".exclusion-b").value,
				}))
				.filter((item) => item.a && item.b);
			const deadlineValue = document.getElementById("deadline").value;
			const minPrice = parsePriceInput(
				document.getElementById("min-price").value,
				"El precio mínimo",
			);
			const maxPrice = parsePriceInput(
				document.getElementById("max-price").value,
				"El precio máximo",
			);
			if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
				throw new Error("El precio mínimo no puede ser mayor que el máximo.");
			}
			const data = await api("/api/events", {
				method: "POST",
				body: JSON.stringify({
					title: document.getElementById("title").value,
					names: names(),
					exclusions: exclusionValues,
					currency: "$",
					inviteMessage: messageInput.value,
					minPrice,
					maxPrice,
					deadline: deadlineValue ? new Date(deadlineValue).toISOString() : null,
				}),
			});
			renderCreated(data);
		} catch (error) {
			errorBox.innerHTML = `<div class="error-box">${escapeHtml(error.message)}</div>`;
		} finally {
			submit.disabled = false;
			submit.textContent = "Sortear y crear links";
		}
	});
}

function renderCreated(data) {
	const adminUrl = `${location.origin}${data.adminPath}`;
	const inviteUrl = `${location.origin}${data.invitePath}`;
	const shareMessage = messageWithLink(data.inviteMessage || inviteTemplate(data.event), inviteUrl);
	const whatsappUrl = whatsappShareUrl(shareMessage);
	shell(`
    <section class="card" style="max-width:820px;margin:38px auto 0">
      <p class="eyebrow">Sorteo creado</p>
      <h1 class="card-title">${escapeHtml(data.event.title)}</h1>
      <p class="card-subtitle">El sorteo ya quedó generado. Guardá estos dos links antes de salir.</p>
      <div class="notice-box"><strong>Importante:</strong> el link de organizador es privado y no se puede recuperar. No lo compartas con los participantes.</div>
      <div class="link-grid">
        <div>
          <span class="label">Link privado del organizador</span>
          <div class="copy-line">
            <input readonly value="${escapeHtml(adminUrl)}" aria-label="Link del organizador">
            <button class="button small" type="button" data-copy="${escapeHtml(adminUrl)}">Copiar</button>
          </div>
        </div>
        <div>
          <span class="label">Link para invitar participantes</span>
          <div class="copy-line">
            <input readonly value="${escapeHtml(inviteUrl)}" aria-label="Link de invitación">
            <button class="button small" type="button" data-copy="${escapeHtml(inviteUrl)}">Copiar</button>
          </div>
        </div>
      </div>
      <div class="field" style="margin-top:20px">
        <span class="label">Mensaje listo para compartir</span>
        <textarea readonly rows="7" aria-label="Mensaje de invitación">${escapeHtml(shareMessage)}</textarea>
      </div>
      <div class="actions">
        <button class="button secondary" type="button" id="copy-share">Copiar mensaje</button>
        <a class="button secondary" href="${escapeHtml(whatsappUrl)}" target="_blank" rel="noopener">Abrir WhatsApp</a>
        <a class="button" href="${escapeHtml(data.adminPath)}">Ir al panel</a>
        <a class="button secondary" href="${escapeHtml(data.invitePath)}">Ver invitación</a>
      </div>
    </section>`);
	document.getElementById("copy-share").addEventListener("click", () => copyText(shareMessage));
}

async function renderAdmin(token) {
	try {
		const data = await api(`/api/admin/${encodeURIComponent(token)}`);
		const claimed = data.participants.filter((participant) => participant.claimed).length;
		const total = data.participants.length;
		const inviteUrl = `${location.origin}/join/${data.inviteToken}`;
		const shareMessage = messageWithLink(
			data.inviteMessage || inviteTemplate(data.event),
			inviteUrl,
		);
		const whatsappUrl = whatsappShareUrl(shareMessage);
		const progress = total ? Math.round((claimed / total) * 100) : 0;
		const participantsHtml = data.participants
			.map(
				(participant) => `
      <article class="participant-card">
        <div class="participant-top">
          <h3 class="participant-name">${escapeHtml(participant.name)}</h3>
          <span class="badge ${participant.claimed ? "done" : "pending"}">${participant.claimed ? "ingresó" : "pendiente"}</span>
        </div>
        <div class="meta">
          ${participant.updatedAt ? `<br>Actualizado: ${escapeHtml(formatDate(participant.updatedAt))}` : ""}
        </div>
        ${participant.wishlist === null ? `<p class="empty-list">Todavía no dejó su lista.</p>` : participant.wishlist ? `<div class="wishlist-text">${escapeHtml(participant.wishlist)}</div>` : `<p class="empty-list">Ingresó, pero no dejó sugerencias.</p>`}
      </article>`,
			)
			.join("");
		const exclusionsHtml = data.exclusions.length
			? data.exclusions
					.map((item) => `<span class="pill">${escapeHtml(item.a)} ↔ ${escapeHtml(item.b)}</span>`)
					.join("")
			: `<span class="pill">Sin exclusiones</span>`;
		const editNamesValue = data.participants.map((participant) => participant.name).join("\n");
		const editExclusionsValue = data.exclusions.map((item) => `${item.a}, ${item.b}`).join("\n");
		const editMessageValue = data.inviteMessage || inviteTemplate(data.event);

		shell(`
      <section class="page-head">
        <div>
          <p class="eyebrow">Panel del organizador</p>
          <h1>${escapeHtml(data.event.title)}</h1>
          <p>${escapeHtml(deadlineLabel(data.event))} · ${escapeHtml(formatPrice(data.event))}</p>
        </div>
        <button class="button secondary" type="button" id="refresh">Actualizar</button>
      </section>

      <section class="card">
        <h2 class="card-title">Invitación</h2>
        <p class="card-subtitle">Enviá este link por WhatsApp o donde quieras. Cada participante elegirá su nombre.</p>
        <div class="copy-line">
          <input readonly value="${escapeHtml(inviteUrl)}" aria-label="Link de invitación">
          <button class="button small" type="button" data-copy="${escapeHtml(inviteUrl)}">Copiar invitación</button>
        </div>
        <div class="field" style="margin-top:16px">
          <span class="label">Mensaje para WhatsApp</span>
          <textarea readonly rows="6" aria-label="Mensaje de invitación">${escapeHtml(shareMessage)}</textarea>
        </div>
        <div class="actions" style="margin-top:12px">
          <button class="button small secondary" type="button" id="copy-share">Copiar mensaje</button>
          <a class="button small secondary" href="${escapeHtml(whatsappUrl)}" target="_blank" rel="noopener">Abrir WhatsApp</a>
        </div>
        <div class="progress-track" aria-label="Progreso"><div class="progress-fill" style="width:${progress}%"></div></div>
        <div class="meta">${claimed} de ${total} personas ya ingresaron</div>
        <div class="stats-grid">
          <div class="stat"><strong>${total}</strong><span>participantes</span></div>
          <div class="stat"><strong>${claimed}</strong><span>ingresaron</span></div>
          <div class="stat"><strong>${total - claimed}</strong><span>pendientes</span></div>
          <div class="stat"><strong>${progress}%</strong><span>completado</span></div>
        </div>
        <div class="notice-box">Este panel nunca muestra quién le tocó a quién. Solo ves el estado de ingreso y las listas de deseos.</div>
        <div class="pill-row">${exclusionsHtml}</div>
      </section>

      <section class="card" style="margin-top:20px">
        <h2 class="card-title">Editar sorteo</h2>
        <p class="card-subtitle">Podés corregir precios, participantes y el mensaje. Si todavía no entró nadie, cambiar la lista vuelve a sortear. Si ya entró alguien, solo se pueden corregir nombres sin agregar ni quitar personas.</p>
        <form id="edit-event-form" class="form-grid" novalidate>
          <div class="field">
            <label for="edit-title">Nombre del sorteo</label>
            <input id="edit-title" maxlength="120" value="${escapeHtml(data.event.title)}">
          </div>
          <div class="form-row">
            <div class="field">
              <label for="edit-min-price">Precio mínimo</label>
              <input id="edit-min-price" type="text" inputmode="decimal" value="${escapeHtml(priceInputValue(data.event.minPrice))}" placeholder="2.000,00">
            </div>
            <div class="field">
              <label for="edit-max-price">Precio máximo</label>
              <input id="edit-max-price" type="text" inputmode="decimal" value="${escapeHtml(priceInputValue(data.event.maxPrice))}" placeholder="15.000,00">
            </div>
          </div>
          <div class="field">
            <label for="edit-names">Participantes</label>
            <textarea id="edit-names" rows="${Math.min(10, Math.max(4, total))}">${escapeHtml(editNamesValue)}</textarea>
            <span class="hint">${claimed ? "Ya hay personas dentro: podés corregir nombres, pero no agregar ni quitar participantes." : "Un nombre por línea. Como todavía no entró nadie, al guardar se vuelve a sortear."}</span>
          </div>
          <div class="field">
            <label for="edit-exclusions">Exclusiones</label>
            <textarea id="edit-exclusions" rows="4" ${claimed ? "disabled" : ""} placeholder="Ana, Bruno">${escapeHtml(editExclusionsValue)}</textarea>
            <span class="hint">Una pareja por línea separada por coma. ${claimed ? "Están bloqueadas porque el sorteo ya tiene participantes." : "Las dos personas de cada fila no pueden regalarse entre sí."}</span>
          </div>
          <div class="field">
            <label for="edit-invite-message">Mensaje para compartir</label>
            <textarea id="edit-invite-message" rows="6" maxlength="1500">${escapeHtml(editMessageValue)}</textarea>
          </div>
          <div id="edit-error"></div>
          <div class="actions">
            <button class="button" type="submit">Guardar cambios</button>
          </div>
        </form>
      </section>

      <section class="card" style="margin-top:20px">
        <div class="exclusion-head">
          <div>
            <h2 class="card-title">Participantes y listas</h2>
            <p class="card-subtitle">Las listas aparecen cuando cada persona entra al sorteo.</p>
          </div>
          <div class="actions" style="margin:0">
            <button class="button small secondary" type="button" id="copy-lists">Copiar listas</button>
          </div>
        </div>
        <div class="participant-grid">${participantsHtml}</div>
      </section>`);

		document.getElementById("refresh").addEventListener("click", () => renderAdmin(token));
		document.getElementById("copy-share").addEventListener("click", () => copyText(shareMessage));
		document.getElementById("copy-lists").addEventListener("click", () => {
			const text = data.participants
				.filter((participant) => participant.wishlist !== null)
				.map(
					(participant) => `${participant.name}:\n${participant.wishlist || "(sin sugerencias)"}`,
				)
				.join("\n\n");
			void copyText(text || "Todavía nadie dejó su lista.");
		});
		attachPriceMask("edit-min-price");
		attachPriceMask("edit-max-price");
		document.getElementById("edit-event-form").addEventListener("submit", async (event) => {
			event.preventDefault();
			const submit = event.currentTarget.querySelector("button[type=submit]");
			const errorBox = document.getElementById("edit-error");
			errorBox.innerHTML = "";
			submit.disabled = true;
			submit.textContent = "Guardando...";
			try {
				const minPrice = parsePriceInput(
					document.getElementById("edit-min-price").value,
					"El precio mínimo",
				);
				const maxPrice = parsePriceInput(
					document.getElementById("edit-max-price").value,
					"El precio máximo",
				);
				if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
					throw new Error("El precio mínimo no puede ser mayor que el máximo.");
				}
				const editNames = document
					.getElementById("edit-names")
					.value.split("\n")
					.map((name) => name.trim())
					.filter(Boolean);
				if (!document.getElementById("edit-title").value.trim()) {
					throw new Error("Completá el nombre del sorteo.");
				}
				if (editNames.length < 2) throw new Error("Agregá al menos dos participantes.");
				await api(`/api/admin/${encodeURIComponent(token)}/event`, {
					method: "PUT",
					body: JSON.stringify({
						title: document.getElementById("edit-title").value,
						minPrice,
						maxPrice,
						names: editNames,
						exclusions: claimed
							? data.exclusions.map((item) => ({ a: item.a, b: item.b }))
							: parseExclusionLines(document.getElementById("edit-exclusions").value),
						inviteMessage: document.getElementById("edit-invite-message").value,
					}),
				});
				showToast("Cambios guardados");
				void renderAdmin(token);
			} catch (error) {
				errorBox.innerHTML = `<div class="error-box">${escapeHtml(error.message)}</div>`;
				submit.disabled = false;
				submit.textContent = "Guardar cambios";
			}
		});
	} catch (error) {
		renderError(error.message);
	}
}

async function renderJoin(inviteToken) {
	try {
		const data = await api(`/api/events/${encodeURIComponent(inviteToken)}`);
		const available = data.participants.filter((participant) => !participant.claimed);
		let stored = null;
		try {
			stored = JSON.parse(localStorage.getItem(`amigo:${data.event.id}`) || "null");
		} catch {}
		if (stored?.token) {
			try {
				await api(`/api/participant/${encodeURIComponent(stored.token)}`);
				location.replace(`/p/${stored.token}`);
				return;
			} catch {
				localStorage.removeItem(`amigo:${data.event.id}`);
			}
		}
		const options = data.participants
			.map(
				(participant) => `
      <option value="${escapeHtml(participant.id)}" ${participant.claimed ? "disabled" : ""}>${escapeHtml(participant.name)}${participant.claimed ? " (ya ingresó)" : ""}</option>`,
			)
			.join("");

		shell(`
      <section class="join-layout">
        <aside class="side-panel">
          <p class="eyebrow">Invitación</p>
          <h1 class="card-title">${escapeHtml(data.event.title)}</h1>
          <p>Una vez que elijas tu nombre, quedará reservado para vos. Después vas a recibir un link personal para volver a ver tu resultado.</p>
          <div class="pill-row">
            <span class="pill">${escapeHtml(formatPrice(data.event))}</span>
            <span class="pill">${escapeHtml(deadlineLabel(data.event))}</span>
            <span class="pill">${available.length} nombres disponibles</span>
          </div>
          ${stored ? `<div class="success-box" style="margin-top:20px">Ya tenés un acceso guardado como <strong>${escapeHtml(stored.name)}</strong>.<br><br><a class="button small" href="/p/${escapeHtml(stored.token)}">Continuar</a></div>` : ""}
        </aside>

        <section class="card">
          <h2 class="card-title">Elegí tu nombre</h2>
          <p class="card-subtitle">Elegí únicamente tu propio nombre. Después vas a recibir un link personal para volver a ver tu resultado.</p>
          ${data.event.locked ? `<div class="error-box">La fecha límite ya pasó. Si ya participaste, entrá con tu link personal.</div>` : ""}
          ${available.length === 0 ? `<div class="notice-box">Todos los nombres ya fueron elegidos.</div>` : ""}
          <form id="join-form" class="form-grid">
            <div class="field">
              <label for="participant">Tu nombre</label>
              <select id="participant" required ${data.event.locked || available.length === 0 ? "disabled" : ""}>
                <option value="">Elegí tu nombre</option>${options}
              </select>
            </div>
            <div class="field">
              <label for="wishlist">Cosas que te gustaría recibir</label>
              <textarea id="wishlist" maxlength="4000" placeholder="Ejemplos, talles, colores, intereses, links o cualquier pista útil..." ${data.event.locked || available.length === 0 ? "disabled" : ""}></textarea>
            </div>
            <div id="join-error"></div>
            <div class="actions">
              <button class="button" type="submit" ${data.event.locked || available.length === 0 ? "disabled" : ""}>Confirmar y ver a quién me tocó</button>
            </div>
          </form>
        </section>
      </section>`);

		document.getElementById("join-form").addEventListener("submit", async (event) => {
			event.preventDefault();
			const form = event.currentTarget;
			const errorBox = document.getElementById("join-error");
			errorBox.innerHTML = "";
			const submit = form.querySelector("button[type=submit]");
			submit.disabled = true;
			submit.textContent = "Reservando nombre...";
			try {
				const result = await api(`/api/events/${encodeURIComponent(inviteToken)}/claim`, {
					method: "POST",
					body: JSON.stringify({
						participantId: document.getElementById("participant").value,
						wishlist: document.getElementById("wishlist").value,
					}),
				});
				const participant = data.participants.find((item) => item.id === result.participant.id);
				localStorage.setItem(
					`amigo:${data.event.id}`,
					JSON.stringify({
						token: result.token,
						name: participant?.name || result.participant.name,
					}),
				);
				location.href = `/p/${result.token}`;
			} catch (error) {
				errorBox.innerHTML = `<div class="error-box">${escapeHtml(error.message)}</div>`;
				submit.disabled = false;
				submit.textContent = "Confirmar y ver a quién me tocó";
			}
		});
	} catch (error) {
		renderError(error.message);
	}
}

function icsEscape(value) {
	return String(value ?? "")
		.replace(/\\/g, "\\\\")
		.replace(/;/g, "\\;")
		.replace(/,/g, "\\,")
		.replace(/\n/g, "\\n");
}

function icsDate(date) {
	return date
		.toISOString()
		.replace(/[-:]/g, "")
		.replace(/\.\d{3}/, "");
}

function calendarFileUrl(data, token, personalUrl) {
	const deadline = data.event.deadline ? new Date(data.event.deadline) : null;
	const validDeadline =
		deadline && !Number.isNaN(deadline.getTime()) && deadline.getTime() > Date.now();
	const start = validDeadline ? deadline : new Date(Date.now() + 7 * 86400000);
	const end = new Date(start.getTime() + 3600000);
	const wishlist = data.assignment.wishlist || "Todavía no dejó sugerencias.";
	const description = [
		`Te tocó regalar a ${data.assignment.name}.`,
		"",
		"Su lista de deseos:",
		wishlist,
		"",
		`Tu link personal: ${personalUrl}`,
	].join("\n");
	const ics = [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//Amigo Invisible//ES",
		"CALSCALE:GREGORIAN",
		"BEGIN:VEVENT",
		`UID:${token}@amigo-invisible`,
		`DTSTAMP:${icsDate(new Date())}`,
		`DTSTART:${icsDate(start)}`,
		`DTEND:${icsDate(end)}`,
		`SUMMARY:${icsEscape(`Amigo invisible: regalo para ${data.assignment.name}`)}`,
		`DESCRIPTION:${icsEscape(description)}`,
		`URL:${icsEscape(personalUrl)}`,
		"END:VEVENT",
		"END:VCALENDAR",
	].join("\r\n");
	return URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
}

async function renderParticipant(token) {
	try {
		const data = await api(`/api/participant/${encodeURIComponent(token)}`);
		const personalUrl = `${location.origin}/p/${token}`;
		const calendarUrl = calendarFileUrl(data, token, personalUrl);
		const wishlistHtml =
			data.assignment.wishlist === null
				? `<div class="notice-box">${escapeHtml(data.assignment.name)} todavía no entró o no dejó su lista. Volvé más tarde para verla acá.</div>`
				: data.assignment.wishlist
					? `<div class="wishlist-text">${escapeHtml(data.assignment.wishlist)}</div>`
					: `<div class="notice-box">${escapeHtml(data.assignment.name)} prefiere sorprenderse o no dejó sugerencias.</div>`;

		shell(`
      <section class="page-head">
        <div>
          <p class="eyebrow">Hola, ${escapeHtml(data.participant.name)}</p>
          <h1>${escapeHtml(data.event.title)}</h1>
          <p>${escapeHtml(deadlineLabel(data.event))} · ${escapeHtml(formatPrice(data.event))}</p>
        </div>
        <button class="button secondary" type="button" id="refresh">Actualizar</button>
      </section>

      <section class="reveal-wrap">
        <div class="reveal-card">
          <div class="reveal-label">Te tocó regalar a</div>
          <h2 class="reveal-name">${escapeHtml(data.assignment.name)}</h2>
          <p class="reveal-sub">Guardá este resultado en secreto. Este link personal es tu única llave para volver a entrar.</p>
          <div class="actions" style="margin-top:24px">
            <button class="button small" type="button" data-copy="${escapeHtml(personalUrl)}">Copiar mi link</button>
            <a class="button small secondary" href="${escapeHtml(calendarUrl)}" download="recordatorio-amigo-invisible.ics">Agregar al calendario</a>
          </div>
          <p class="hint" style="margin-top:12px">El evento de calendario usa la fecha límite si está configurada; si no, te propone una fecha dentro de una semana y podés cambiarla antes de guardarlo.</p>
        </div>

        <div class="form-grid">
          <section class="card">
            <h2 class="card-title">La lista de ${escapeHtml(data.assignment.name)}</h2>
            ${wishlistHtml}
          </section>

          <section class="card">
            <h2 class="card-title">Tu lista</h2>
            <p class="card-subtitle">Podés editarla hasta la fecha límite. El organizador puede ver tu lista, pero nunca quién te tocó ni quién te regala.</p>
            ${data.event.locked ? `<div class="notice-box">La fecha límite ya pasó, por eso esta información está bloqueada.</div>` : ""}
            <form id="participant-form" class="form-grid">
              <div class="field">
                <label for="own-wishlist">Cosas que te gustaría recibir</label>
                <textarea id="own-wishlist" maxlength="4000" ${data.event.locked ? "disabled" : ""}>${escapeHtml(data.participant.wishlist)}</textarea>
              </div>
              <div id="participant-error"></div>
              <div class="actions">
                <button class="button" type="submit" ${data.event.locked ? "disabled" : ""}>Guardar cambios</button>
              </div>
            </form>
          </section>
        </div>
      </section>`);

		document.getElementById("refresh").addEventListener("click", () => renderParticipant(token));
		document.getElementById("participant-form").addEventListener("submit", async (event) => {
			event.preventDefault();
			const submit = event.currentTarget.querySelector("button[type=submit]");
			const errorBox = document.getElementById("participant-error");
			errorBox.innerHTML = "";
			submit.disabled = true;
			submit.textContent = "Guardando...";
			try {
				await api(`/api/participant/${encodeURIComponent(token)}`, {
					method: "PUT",
					body: JSON.stringify({
						wishlist: document.getElementById("own-wishlist").value,
					}),
				});
				showToast("Cambios guardados");
				void renderParticipant(token);
			} catch (error) {
				errorBox.innerHTML = `<div class="error-box">${escapeHtml(error.message)}</div>`;
				submit.disabled = false;
				submit.textContent = "Guardar cambios";
			}
		});
	} catch (error) {
		renderError(error.message);
	}
}

function route() {
	const parts = location.pathname.split("/").filter(Boolean);
	if (parts[0] === "admin" && parts[1]) return renderAdmin(parts[1]);
	if (parts[0] === "join" && parts[1]) return renderJoin(parts[1]);
	if (parts[0] === "p" && parts[1]) return renderParticipant(parts[1]);
	return renderHome();
}

void route();
