// Deliberately small English blocklist for the public demo. Match complete
// hyphen-separated words to avoid rejecting unrelated names by substring.
const blockedWords = new Set([
	"asshole",
	"bitch",
	"cunt",
	"dickhead",
	"fuck",
	"fucker",
	"fucking",
	"motherfucker",
	"shit",
	"shitty",
]);

export function hasBlockedSubdomainWord(label: string): boolean {
	return label.split("-").some((word) => blockedWords.has(word));
}
