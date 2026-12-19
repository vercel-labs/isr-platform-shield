import { Profanity } from "@2toad/profanity";

const profanity = new Profanity({ languages: ["en"], wholeWord: true });

export function hasBlockedSubdomainWord(label: string): boolean {
	return profanity.exists(label.replaceAll("-", " "));
}
