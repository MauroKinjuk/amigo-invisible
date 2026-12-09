export function pairKey(a: string, b: string): string {
	return [a, b].sort().join("|");
}

function randomIndex(max: number): number {
	const values = new Uint32Array(1);
	const limit = Math.floor(0x100000000 / max) * max;
	do {
		crypto.getRandomValues(values);
	} while (values[0] >= limit);
	return values[0] % max;
}

function shuffled<T>(items: T[]): T[] {
	const copy = [...items];
	for (let index = copy.length - 1; index > 0; index -= 1) {
		const other = randomIndex(index + 1);
		[copy[index], copy[other]] = [copy[other], copy[index]];
	}
	return copy;
}

export function createAssignments(
	participantIds: string[],
	exclusions: Set<string>,
): Map<string, string> | null {
	if (participantIds.length < 2) return null;

	const adjacency = new Map<string, string[]>();
	for (const giver of participantIds) {
		const recipients = participantIds.filter(
			(recipient) => recipient !== giver && !exclusions.has(pairKey(giver, recipient)),
		);
		adjacency.set(giver, shuffled(recipients));
	}

	const givers = shuffled(participantIds).sort(
		(a, b) => (adjacency.get(a)?.length ?? 0) - (adjacency.get(b)?.length ?? 0),
	);
	const recipientToGiver = new Map<string, string>();

	function augment(giver: string, seenRecipients: Set<string>): boolean {
		for (const recipient of adjacency.get(giver) ?? []) {
			if (seenRecipients.has(recipient)) continue;
			seenRecipients.add(recipient);
			const currentGiver = recipientToGiver.get(recipient);
			if (!currentGiver || augment(currentGiver, seenRecipients)) {
				recipientToGiver.set(recipient, giver);
				return true;
			}
		}
		return false;
	}

	for (const giver of givers) {
		if (!augment(giver, new Set())) return null;
	}

	const assignments = new Map<string, string>();
	for (const [recipient, giver] of recipientToGiver) {
		assignments.set(giver, recipient);
	}
	if (assignments.size !== participantIds.length) return null;
	return assignments;
}
