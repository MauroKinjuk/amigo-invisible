import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { createAssignments, pairKey } from "../src/draw.ts";

function jsonRequest(url: string, method: string, body: unknown): Request {
	return new Request(url, {
		method,
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
}

async function createEvent() {
	const response = await exports.default.fetch(
		jsonRequest("https://example.com/api/events", "POST", {
			title: "Prueba familiar",
			names: ["Ana", "Bruno", "Carla", "Diego"],
			exclusions: [{ a: "Ana", b: "Bruno" }],
			currency: "$",
			minPrice: 100,
			maxPrice: 500,
			deadline: new Date(Date.now() + 86400000).toISOString(),
		}),
	);
	expect(response.status).toBe(200);
	return (await response.json()) as {
		adminToken: string;
		inviteToken: string;
		event: { id: string };
	};
}

it("genera asignaciones válidas respetando exclusiones", () => {
	for (let attempt = 0; attempt < 30; attempt += 1) {
		const ids = ["a", "b", "c", "d", "e"];
		const exclusions = new Set([pairKey("a", "b"), pairKey("c", "d")]);
		const assignments = createAssignments(ids, exclusions);
		expect(assignments).not.toBeNull();
		expect(assignments?.size).toBe(ids.length);
		const recipients = new Set(assignments?.values());
		expect(recipients.size).toBe(ids.length);
		for (const [giver, recipient] of assignments ?? []) {
			expect(recipient).not.toBe(giver);
			expect(exclusions.has(pairKey(giver, recipient))).toBe(false);
		}
	}
});

it("crea un sorteo y no expone asignaciones al organizador", async () => {
	const created = await createEvent();
	const admin = await exports.default.fetch(`https://example.com/api/admin/${created.adminToken}`);
	expect(admin.status).toBe(200);
	const data = (await admin.json()) as { participants: Record<string, unknown>[] };
	expect(data.participants).toHaveLength(4);
	expect(JSON.stringify(data)).not.toContain("assigned_to");
	expect(JSON.stringify(data)).not.toContain("assignment");
});

it("permite reclamar un nombre una sola vez y muestra el resultado al participante", async () => {
	const created = await createEvent();
	const invite = await exports.default.fetch(
		`https://example.com/api/events/${created.inviteToken}`,
	);
	expect(invite.status).toBe(200);
	const inviteData = (await invite.json()) as {
		participants: { id: string; name: string; claimed: boolean }[];
	};
	expect(inviteData.participants[0]).not.toHaveProperty("email");
	const first = inviteData.participants[0];

	const claim = await exports.default.fetch(
		jsonRequest(`https://example.com/api/events/${created.inviteToken}/claim`, "POST", {
			participantId: first.id,
			wishlist: "Libros y chocolate",
		}),
	);
	expect(claim.status).toBe(200);
	const claimData = (await claim.json()) as {
		token: string;
		participant: { name: string; wishlist: string };
		assignment: { name: string };
	};
	expect(claimData.participant.name).toBe(first.name);
	expect(claimData.assignment.name).toBeTruthy();

	const duplicate = await exports.default.fetch(
		jsonRequest(`https://example.com/api/events/${created.inviteToken}/claim`, "POST", {
			participantId: first.id,
			email: "otra@example.com",
			wishlist: "Intento duplicado",
		}),
	);
	expect(duplicate.status).toBe(409);

	const participant = await exports.default.fetch(
		`https://example.com/api/participant/${claimData.token}`,
	);
	expect(participant.status).toBe(200);
	const participantData = (await participant.json()) as { participant: { wishlist: string } };
	expect(participantData.participant.wishlist).toBe("Libros y chocolate");
});

it("rechaza sorteos imposibles por exclusiones", async () => {
	const response = await exports.default.fetch(
		jsonRequest("https://example.com/api/events", "POST", {
			title: "Imposible",
			names: ["Ana", "Bruno"],
			exclusions: [{ a: "Ana", b: "Bruno" }],
		}),
	);
	expect(response.status).toBe(422);
});

it("permite editar precios y participantes antes de que entre alguien", async () => {
	const created = await createEvent();
	const update = await exports.default.fetch(
		jsonRequest(`https://example.com/api/admin/${created.adminToken}/event`, "PUT", {
			title: "Prueba editada",
			minPrice: 2000,
			maxPrice: 5000,
			inviteMessage: "Mensaje editado {link}",
			names: ["Ana", "Bruno", "Carla", "Diego", "Elena"],
			exclusions: [
				{ a: "Ana", b: "Bruno" },
				{ a: "Carla", b: "Elena" },
			],
		}),
	);
	expect(update.status).toBe(200);

	const admin = await exports.default.fetch(`https://example.com/api/admin/${created.adminToken}`);
	const data = (await admin.json()) as {
		event: { title: string; minPrice: number; maxPrice: number };
		inviteMessage: string;
		participants: { name: string }[];
		exclusions: { a: string; b: string }[];
	};
	expect(data.event.title).toBe("Prueba editada");
	expect(data.event.minPrice).toBe(2000);
	expect(data.event.maxPrice).toBe(5000);
	expect(data.inviteMessage).toBe("Mensaje editado {link}");
	expect(data.participants.map((participant) => participant.name)).toEqual([
		"Ana",
		"Bruno",
		"Carla",
		"Diego",
		"Elena",
	]);
	expect(data.exclusions).toHaveLength(2);
});

it("permite corregir nombres después del primer ingreso pero no agregar participantes", async () => {
	const created = await createEvent();
	const invite = await exports.default.fetch(
		`https://example.com/api/events/${created.inviteToken}`,
	);
	const inviteData = (await invite.json()) as {
		participants: { id: string; name: string }[];
	};
	const first = inviteData.participants[0];
	const claim = await exports.default.fetch(
		jsonRequest(`https://example.com/api/events/${created.inviteToken}/claim`, "POST", {
			participantId: first.id,
			email: "",
			wishlist: "Chocolate",
		}),
	);
	const claimData = (await claim.json()) as { token: string; assignment: { name: string } };

	const rename = await exports.default.fetch(
		jsonRequest(`https://example.com/api/admin/${created.adminToken}/event`, "PUT", {
			names: ["Ana María", "Bruno", "Carla", "Diego"],
			exclusions: [{ a: "Ana", b: "Bruno" }],
		}),
	);
	expect(rename.status).toBe(200);
	const participant = await exports.default.fetch(
		`https://example.com/api/participant/${claimData.token}`,
	);
	const participantData = (await participant.json()) as {
		participant: { name: string };
		assignment: { name: string };
	};
	expect(participantData.participant.name).toBe("Ana María");
	expect(participantData.assignment.name).toBe(claimData.assignment.name);

	const add = await exports.default.fetch(
		jsonRequest(`https://example.com/api/admin/${created.adminToken}/event`, "PUT", {
			names: ["Ana María", "Bruno", "Carla", "Diego", "Elena"],
		}),
	);
	expect(add.status).toBe(409);
});
