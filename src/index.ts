import { createAssignments, pairKey } from "./draw.ts";
import { SCHEMA_STATEMENTS } from "./schema.ts";

type EventRow = {
	id: string;
	admin_token: string;
	invite_token: string;
	title: string;
	currency: string;
	min_price: number | null;
	max_price: number | null;
	deadline: string | null;
	invite_message: string | null;
	created_at: string;
};

type ParticipantRow = {
	id: string;
	event_id: string;
	name: string;
	assigned_to_id: string | null;
	email: string | null;
	wishlist: string | null;
	claim_token: string | null;
	claimed_at: string | null;
	updated_at: string | null;
	email_status: string;
	email_error: string | null;
	email_sent_at: string | null;
	created_at: string;
};

type ParticipantStateRow = ParticipantRow & {
	event_title: string;
	event_currency: string;
	event_min_price: number | null;
	event_max_price: number | null;
	event_deadline: string | null;
	recipient_name: string | null;
	recipient_wishlist: string | null;
	recipient_claimed_at: string | null;
};

class HttpError extends Error {
	status: number;

	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

const schemaPromises = new WeakMap<object, Promise<void>>();

function ensureSchema(env: Env): Promise<void> {
	const key = env.DB as unknown as object;
	let promise = schemaPromises.get(key);
	if (!promise) {
		promise = (async () => {
			await env.DB.batch(SCHEMA_STATEMENTS.map((statement) => env.DB.prepare(statement)));
			const columns = await env.DB.prepare("PRAGMA table_info(events)").all<{ name: string }>();
			if (!columns.results.some((column) => column.name === "invite_message")) {
				await env.DB.prepare("ALTER TABLE events ADD COLUMN invite_message TEXT").run();
			}
		})();
		schemaPromises.set(key, promise);
	}
	return promise;
}

function jsonResponse(data: unknown, status = 200): Response {
	return Response.json(data, {
		status,
		headers: { "cache-control": "no-store" },
	});
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
	let value: unknown;
	try {
		value = await request.json();
	} catch {
		throw new HttpError(400, "El cuerpo de la solicitud no es JSON válido.");
	}
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new HttpError(400, "El cuerpo de la solicitud no es válido.");
	}
	return value as Record<string, unknown>;
}

function cleanText(
	value: unknown,
	field: string,
	{ min = 0, max, required = false }: { min?: number; max: number; required?: boolean },
): string {
	if (value === undefined || value === null) {
		if (required) throw new HttpError(400, `Falta ${field}.`);
		return "";
	}
	if (typeof value !== "string") throw new HttpError(400, `${field} debe ser texto.`);
	const cleaned = value.trim();
	if (required && cleaned.length < min) throw new HttpError(400, `Falta ${field}.`);
	if (cleaned.length > max) throw new HttpError(400, `${field} es demasiado largo.`);
	return cleaned;
}

function optionalNumber(value: unknown, field: string): number | null {
	if (value === undefined || value === null || value === "") return null;
	const number = Number(value);
	if (!Number.isFinite(number) || number < 0 || number > 100000000) {
		throw new HttpError(400, `${field} debe ser un número válido.`);
	}
	return Math.round(number * 100) / 100;
}

function token(): string {
	return crypto.randomUUID().replaceAll("-", "");
}

function nowIso(): string {
	return new Date().toISOString();
}

function isPassed(deadline: string | null): boolean {
	if (!deadline) return false;
	const time = Date.parse(deadline);
	return Number.isFinite(time) && time <= Date.now();
}

function publicEvent(event: EventRow) {
	return {
		id: event.id,
		title: event.title,
		currency: event.currency,
		minPrice: event.min_price,
		maxPrice: event.max_price,
		deadline: event.deadline,
		createdAt: event.created_at,
		locked: isPassed(event.deadline),
	};
}

async function eventByInvite(env: Env, inviteToken: string): Promise<EventRow> {
	const event = await env.DB.prepare("SELECT * FROM events WHERE invite_token = ?")
		.bind(inviteToken)
		.first<EventRow>();
	if (!event) throw new HttpError(404, "No encontramos ese sorteo.");
	return event;
}

async function eventByAdmin(env: Env, adminToken: string): Promise<EventRow> {
	const event = await env.DB.prepare("SELECT * FROM events WHERE admin_token = ?")
		.bind(adminToken)
		.first<EventRow>();
	if (!event) throw new HttpError(404, "No encontramos ese panel de organización.");
	return event;
}

function parseParticipantsAndExclusions(
	body: Record<string, unknown>,
	idForName?: (name: string, index: number) => string,
) {
	if (!Array.isArray(body.names))
		throw new HttpError(400, "La lista de participantes no es válida.");
	const names = body.names
		.map((name) => cleanText(name, "un nombre", { max: 60 }))
		.filter(Boolean)
		.slice(0, 100);
	if (names.length < 2) throw new HttpError(400, "Necesitás al menos dos participantes.");
	if (names.length > 80) throw new HttpError(400, "El máximo es de 80 participantes.");

	const normalized = new Map<string, string>();
	for (const name of names) {
		const key = name.toLocaleLowerCase();
		if (normalized.has(key)) throw new HttpError(400, `El nombre "${name}" está repetido.`);
		normalized.set(key, name);
	}

	const participants = names.map((name, index) => ({
		id: idForName?.(name, index) ?? crypto.randomUUID(),
		name,
	}));
	const participantByName = new Map(
		participants.map((participant) => [participant.name.toLocaleLowerCase(), participant]),
	);
	const exclusions = new Set<string>();
	const exclusionRows: { id: string; a: string; b: string }[] = [];

	if (body.exclusions !== undefined) {
		if (!Array.isArray(body.exclusions))
			throw new HttpError(400, "Las exclusiones no son válidas.");
		for (const item of body.exclusions.slice(0, 200)) {
			if (!item || typeof item !== "object" || Array.isArray(item)) continue;
			const exclusion = item as Record<string, unknown>;
			const aName = cleanText(exclusion.a, "una exclusión", { max: 60 });
			const bName = cleanText(exclusion.b, "una exclusión", { max: 60 });
			if (!aName && !bName) continue;
			const a = participantByName.get(aName.toLocaleLowerCase());
			const b = participantByName.get(bName.toLocaleLowerCase());
			if (!a || !b)
				throw new HttpError(400, "Una exclusión menciona a alguien que no está en la lista.");
			if (a.id === b.id)
				throw new HttpError(400, "Una exclusión no puede tener dos veces el mismo nombre.");
			const key = pairKey(a.id, b.id);
			if (!exclusions.has(key)) {
				exclusions.add(key);
				exclusionRows.push({ id: crypto.randomUUID(), a: a.id, b: b.id });
			}
		}
	}

	return { participants, exclusions, exclusionRows };
}

async function createEvent(request: Request, env: Env): Promise<Response> {
	const body = await readJson(request);
	const title = cleanText(body.title, "el nombre del sorteo", { min: 1, max: 120, required: true });
	const currency = cleanText(body.currency, "la moneda", { max: 12 }) || "$";
	const inviteMessage = cleanText(body.inviteMessage, "el mensaje de invitación", { max: 1500 });
	const minPrice = optionalNumber(body.minPrice, "El precio mínimo");
	const maxPrice = optionalNumber(body.maxPrice, "El precio máximo");
	if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
		throw new HttpError(400, "El precio mínimo no puede ser mayor que el máximo.");
	}

	let deadline: string | null = null;
	const rawDeadline = cleanText(body.deadline, "la fecha límite", { max: 80 });
	if (rawDeadline) {
		const time = Date.parse(rawDeadline);
		if (!Number.isFinite(time)) throw new HttpError(400, "La fecha límite no es válida.");
		if (time <= Date.now()) throw new HttpError(400, "La fecha límite tiene que ser futura.");
		deadline = new Date(time).toISOString();
	}

	const { participants, exclusions, exclusionRows } = parseParticipantsAndExclusions(body);
	const assignments = createAssignments(
		participants.map((participant) => participant.id),
		exclusions,
	);
	if (!assignments) {
		throw new HttpError(
			422,
			"Con esas exclusiones no existe un sorteo posible. Quitá alguna e intentá de nuevo.",
		);
	}

	const event = {
		id: crypto.randomUUID(),
		adminToken: token(),
		inviteToken: token(),
	};
	const createdAt = nowIso();
	const statements = [
		env.DB.prepare(
			"INSERT INTO events (id, admin_token, invite_token, title, currency, min_price, max_price, deadline, invite_message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		).bind(
			event.id,
			event.adminToken,
			event.inviteToken,
			title,
			currency,
			minPrice,
			maxPrice,
			deadline,
			inviteMessage || null,
			createdAt,
		),
	];
	for (const participant of participants) {
		statements.push(
			env.DB.prepare(
				"INSERT INTO participants (id, event_id, name, assigned_to_id, created_at) VALUES (?, ?, ?, ?, ?)",
			).bind(
				participant.id,
				event.id,
				participant.name,
				assignments.get(participant.id) ?? null,
				createdAt,
			),
		);
	}
	for (const exclusion of exclusionRows) {
		statements.push(
			env.DB.prepare(
				"INSERT INTO exclusions (id, event_id, a_participant_id, b_participant_id) VALUES (?, ?, ?, ?)",
			).bind(exclusion.id, event.id, exclusion.a, exclusion.b),
		);
	}
	await env.DB.batch(statements);

	return jsonResponse({
		event: {
			id: event.id,
			title,
			currency,
			minPrice,
			maxPrice,
			deadline,
			inviteMessage,
			createdAt,
		},
		adminToken: event.adminToken,
		inviteToken: event.inviteToken,
		inviteMessage,
		adminPath: `/admin/${event.adminToken}`,
		invitePath: `/join/${event.inviteToken}`,
	});
}

async function inviteState(env: Env, inviteToken: string): Promise<Response> {
	const event = await eventByInvite(env, inviteToken);
	const participants = await env.DB.prepare(
		"SELECT id, name, claim_token, created_at FROM participants WHERE event_id = ? ORDER BY rowid",
	)
		.bind(event.id)
		.all<Pick<ParticipantRow, "id" | "name" | "claim_token" | "created_at">>();

	return jsonResponse({
		event: publicEvent(event),
		participants: participants.results.map((participant) => ({
			id: participant.id,
			name: participant.name,
			claimed: Boolean(participant.claim_token),
		})),
	});
}

async function claimParticipant(
	request: Request,
	env: Env,
	inviteToken: string,
): Promise<Response> {
	const event = await eventByInvite(env, inviteToken);
	if (isPassed(event.deadline)) throw new HttpError(409, "La fecha límite ya pasó.");

	const body = await readJson(request);
	const participantId = cleanText(body.participantId, "tu nombre", {
		min: 1,
		max: 80,
		required: true,
	});
	const wishlist = cleanText(body.wishlist, "la lista de deseos", { max: 4000 });
	const claimToken = token();
	const now = nowIso();

	const result = await env.DB.prepare(
		`UPDATE participants
		 SET claim_token = ?, claimed_at = ?, updated_at = ?, email = ?, wishlist = ?, email_status = ?, email_error = NULL
		 WHERE id = ? AND event_id = ? AND claim_token IS NULL`,
	)
		.bind(claimToken, now, now, null, wishlist, "none", participantId, event.id)
		.run();

	if (!result.meta.changes) {
		throw new HttpError(409, "Ese nombre ya fue elegido. Si fuiste vos, usá tu link personal.");
	}

	return jsonResponse(await participantState(env, claimToken));
}

async function participantState(env: Env, claimToken: string) {
	const participant = await env.DB.prepare(
		`SELECT p.*, e.title AS event_title, e.currency AS event_currency, e.min_price AS event_min_price,
		        e.max_price AS event_max_price, e.deadline AS event_deadline,
		        r.name AS recipient_name, r.wishlist AS recipient_wishlist, r.claimed_at AS recipient_claimed_at
		 FROM participants p
		 JOIN events e ON e.id = p.event_id
		 LEFT JOIN participants r ON r.id = p.assigned_to_id
		 WHERE p.claim_token = ?`,
	)
		.bind(claimToken)
		.first<ParticipantStateRow>();
	if (!participant) throw new HttpError(404, "No encontramos ese acceso de participante.");

	return {
		token: claimToken,
		participant: {
			id: participant.id,
			name: participant.name,
			wishlist: participant.wishlist ?? "",
			claimedAt: participant.claimed_at,
			updatedAt: participant.updated_at,
		},
		assignment: {
			name: participant.recipient_name,
			wishlist: participant.recipient_claimed_at ? (participant.recipient_wishlist ?? "") : null,
			ready: Boolean(participant.recipient_claimed_at),
		},
		event: {
			id: participant.event_id,
			title: participant.event_title,
			currency: participant.event_currency,
			minPrice: participant.event_min_price,
			maxPrice: participant.event_max_price,
			deadline: participant.event_deadline,
			locked: isPassed(participant.event_deadline),
		},
	};
}

async function getParticipant(env: Env, claimToken: string): Promise<Response> {
	return jsonResponse(await participantState(env, claimToken));
}

async function updateParticipant(
	request: Request,
	env: Env,
	claimToken: string,
): Promise<Response> {
	const current = await participantState(env, claimToken);
	if (current.event.locked)
		throw new HttpError(409, "La fecha límite ya pasó y no se puede editar.");

	const body = await readJson(request);
	const wishlist = cleanText(body.wishlist, "la lista de deseos", { max: 4000 });

	await env.DB.prepare(
		`UPDATE participants
		 SET email = NULL, wishlist = ?, updated_at = ?, email_status = 'none', email_error = NULL
		 WHERE claim_token = ?`,
	)
		.bind(wishlist, nowIso(), claimToken)
		.run();

	return jsonResponse(await participantState(env, claimToken));
}

async function updateEvent(request: Request, env: Env, adminToken: string): Promise<Response> {
	const event = await eventByAdmin(env, adminToken);
	const body = await readJson(request);
	const title =
		body.title === undefined
			? event.title
			: cleanText(body.title, "el nombre del sorteo", { min: 1, max: 120, required: true });
	const inviteMessage =
		body.inviteMessage === undefined
			? event.invite_message || ""
			: cleanText(body.inviteMessage, "el mensaje de invitación", { max: 1500 });
	const minPrice =
		body.minPrice === undefined
			? event.min_price
			: optionalNumber(body.minPrice, "El precio mínimo");
	const maxPrice =
		body.maxPrice === undefined
			? event.max_price
			: optionalNumber(body.maxPrice, "El precio máximo");
	if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
		throw new HttpError(400, "El precio mínimo no puede ser mayor que el máximo.");
	}

	const existing = await env.DB.prepare(
		"SELECT id, name, claimed_at FROM participants WHERE event_id = ? ORDER BY rowid",
	)
		.bind(event.id)
		.all<Pick<ParticipantRow, "id" | "name" | "claimed_at">>();
	const anyClaimed = existing.results.some((participant) => participant.claimed_at);
	const statements = [
		env.DB.prepare(
			"UPDATE events SET title = ?, min_price = ?, max_price = ?, invite_message = ? WHERE id = ?",
		).bind(title, minPrice, maxPrice, inviteMessage || null, event.id),
	];

	if (body.names !== undefined) {
		const exactIds = new Map(
			existing.results.map((participant) => [participant.name.toLocaleLowerCase(), participant.id]),
		);
		const usedExactIds = new Set<string>();
		const parsed = parseParticipantsAndExclusions(
			anyClaimed ? { ...body, exclusions: [] } : body,
			(name) => {
				const id = exactIds.get(name.toLocaleLowerCase());
				if (id && !usedExactIds.has(id)) {
					usedExactIds.add(id);
					return id;
				}
				return crypto.randomUUID();
			},
		);

		if (anyClaimed) {
			if (parsed.participants.length !== existing.results.length) {
				throw new HttpError(
					409,
					"Ya hay personas dentro del sorteo: podés corregir nombres, pero no agregar ni quitar participantes.",
				);
			}
			const existingIds = new Set(existing.results.map((participant) => participant.id));
			const usedIds = new Set(
				parsed.participants
					.map((participant) => participant.id)
					.filter((id) => existingIds.has(id)),
			);
			const unusedExisting = existing.results.filter((participant) => !usedIds.has(participant.id));
			const replacements = parsed.participants.filter(
				(participant) => !existingIds.has(participant.id),
			);
			for (const [index, participant] of replacements.entries()) {
				const previousId = participant.id;
				participant.id = unusedExisting[index].id;
				for (const row of parsed.exclusionRows) {
					if (row.a === previousId) row.a = participant.id;
					if (row.b === previousId) row.b = participant.id;
				}
			}
			const beforeById = new Map(
				existing.results.map((participant) => [participant.id, participant]),
			);
			for (const participant of parsed.participants) {
				const before = beforeById.get(participant.id);
				if (before && before.name !== participant.name) {
					statements.push(
						env.DB.prepare("UPDATE participants SET name = ? WHERE id = ?").bind(
							participant.name,
							participant.id,
						),
					);
				}
			}
		} else {
			const assignments = createAssignments(
				parsed.participants.map((participant) => participant.id),
				parsed.exclusions,
			);
			if (!assignments) {
				throw new HttpError(
					422,
					"Con esas exclusiones no existe un sorteo posible. Quitá alguna e intentá de nuevo.",
				);
			}
			statements.push(
				env.DB.prepare("DELETE FROM exclusions WHERE event_id = ?").bind(event.id),
				env.DB.prepare("DELETE FROM participants WHERE event_id = ?").bind(event.id),
			);
			const createdAt = nowIso();
			for (const participant of parsed.participants) {
				statements.push(
					env.DB.prepare(
						"INSERT INTO participants (id, event_id, name, assigned_to_id, created_at) VALUES (?, ?, ?, ?, ?)",
					).bind(
						participant.id,
						event.id,
						participant.name,
						assignments.get(participant.id) ?? null,
						createdAt,
					),
				);
			}
			for (const exclusion of parsed.exclusionRows) {
				statements.push(
					env.DB.prepare(
						"INSERT INTO exclusions (id, event_id, a_participant_id, b_participant_id) VALUES (?, ?, ?, ?)",
					).bind(exclusion.id, event.id, exclusion.a, exclusion.b),
				);
			}
		}
	}

	await env.DB.batch(statements);
	return jsonResponse({ ok: true });
}

async function adminState(env: Env, adminToken: string): Promise<Response> {
	const event = await eventByAdmin(env, adminToken);
	const participants = await env.DB.prepare(
		`SELECT id, name, wishlist, claimed_at, updated_at
		 FROM participants WHERE event_id = ? ORDER BY rowid`,
	)
		.bind(event.id)
		.all<Pick<ParticipantRow, "id" | "name" | "wishlist" | "claimed_at" | "updated_at">>();
	const exclusions = await env.DB.prepare(
		`SELECT a.name AS a_name, b.name AS b_name
		 FROM exclusions x
		 JOIN participants a ON a.id = x.a_participant_id
		 JOIN participants b ON b.id = x.b_participant_id
		 WHERE x.event_id = ?`,
	)
		.bind(event.id)
		.all<{ a_name: string; b_name: string }>();

	return jsonResponse({
		event: publicEvent(event),
		inviteToken: event.invite_token,
		inviteMessage: event.invite_message || "",
		participants: participants.results.map((participant) => ({
			id: participant.id,
			name: participant.name,
			wishlist: participant.claimed_at ? (participant.wishlist ?? "") : null,
			claimed: Boolean(participant.claimed_at),
			claimedAt: participant.claimed_at,
			updatedAt: participant.updated_at,
		})),
		exclusions: exclusions.results.map((row) => ({ a: row.a_name, b: row.b_name })),
	});
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
	if (request.method === "POST" && url.pathname === "/api/events") return createEvent(request, env);

	const inviteMatch = url.pathname.match(/^\/api\/events\/([^/]+)(\/claim)?$/);
	if (inviteMatch) {
		if (request.method === "GET" && !inviteMatch[2]) return inviteState(env, inviteMatch[1]);
		if (request.method === "POST" && inviteMatch[2] === "/claim")
			return claimParticipant(request, env, inviteMatch[1]);
	}

	const participantMatch = url.pathname.match(/^\/api\/participant\/([^/]+)$/);
	if (participantMatch) {
		if (request.method === "GET") return getParticipant(env, participantMatch[1]);
		if (request.method === "PUT") return updateParticipant(request, env, participantMatch[1]);
	}

	const adminMatch = url.pathname.match(/^\/api\/admin\/([^/]+)(\/event)?$/);
	if (adminMatch) {
		if (request.method === "GET" && !adminMatch[2]) return adminState(env, adminMatch[1]);
		if (request.method === "PUT" && adminMatch[2] === "/event")
			return updateEvent(request, env, adminMatch[1]);
	}

	throw new HttpError(404, "Esa ruta de API no existe.");
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		try {
			if (url.pathname.startsWith("/api/")) {
				await ensureSchema(env);
				return await handleApi(request, env, url);
			}
			return await env.ASSETS.fetch(request);
		} catch (error) {
			if (error instanceof HttpError) {
				return jsonResponse({ error: error.message }, error.status);
			}
			console.error("unexpected_error", {
				path: url.pathname,
				message: error instanceof Error ? error.message : String(error),
			});
			return jsonResponse({ error: "Algo salió mal. Probá de nuevo en un momento." }, 500);
		}
	},
} satisfies ExportedHandler<Env>;
