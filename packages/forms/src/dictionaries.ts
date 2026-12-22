/**
 * The built-in form texts in every form language. Import this on the server
 * only: respondents get their one language along with the form, so the web
 * bundle never carries all of them.
 */
import { AR } from "./dictionaries/ar";
import { BN } from "./dictionaries/bn";
import { CA } from "./dictionaries/ca";
import { CS } from "./dictionaries/cs";
import { DE } from "./dictionaries/de";
import { ES } from "./dictionaries/es";
import { EU } from "./dictionaries/eu";
import { FR } from "./dictionaries/fr";
import { GL } from "./dictionaries/gl";
import { HI } from "./dictionaries/hi";
import { HU } from "./dictionaries/hu";
import { IT } from "./dictionaries/it";
import { JA } from "./dictionaries/ja";
import { JV } from "./dictionaries/jv";
import { KO } from "./dictionaries/ko";
import { MR } from "./dictionaries/mr";
import { NL } from "./dictionaries/nl";
import { PA } from "./dictionaries/pa";
import { PL } from "./dictionaries/pl";
import { PT } from "./dictionaries/pt";
import { RU } from "./dictionaries/ru";
import { SK } from "./dictionaries/sk";
import { SR } from "./dictionaries/sr";
import { SV } from "./dictionaries/sv";
import { TA } from "./dictionaries/ta";
import { TE } from "./dictionaries/te";
import { TR } from "./dictionaries/tr";
import { UK } from "./dictionaries/uk";
import { UR } from "./dictionaries/ur";
import { VI } from "./dictionaries/vi";
import { ZH } from "./dictionaries/zh";
import { ENGLISH, type FormDictionary } from "./dictionary";
import { type Language, toLanguage } from "./localization";

const DICTIONARIES: Record<Language, FormDictionary> = {
	ar: AR,
	bn: BN,
	ca: CA,
	cs: CS,
	de: DE,
	en: ENGLISH,
	es: ES,
	eu: EU,
	fr: FR,
	gl: GL,
	hi: HI,
	hu: HU,
	it: IT,
	ja: JA,
	jv: JV,
	ko: KO,
	mr: MR,
	nl: NL,
	pa: PA,
	pl: PL,
	pt: PT,
	ru: RU,
	sk: SK,
	sr: SR,
	sv: SV,
	ta: TA,
	te: TE,
	tr: TR,
	uk: UK,
	ur: UR,
	vi: VI,
	zh: ZH,
};

export function getDictionary(
	language: string | null | undefined
): FormDictionary {
	return DICTIONARIES[toLanguage(language) ?? "en"];
}
