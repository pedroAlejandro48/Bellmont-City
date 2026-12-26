import { expect, test } from "vitest";
import { isClean } from "@/lib/cleanText";
test("bad words are refused, however they're written", () => {
  const bad = ["penis", "xpenisx", "p3n1s", "pen15", "big_penis_69", "p.e.n.i.s", "P e n i s", "pen is", "peeeenis", "PéNïS", "реnis", "𝓹𝓮𝓷𝓲𝓼", "ｐｅｎｉｓ",
    "fuck_you", "fuuuck", "f_u_c_k", "fck", "sh1t", "$hit", "bullshit", "a55", "BigAss", "ass", "asshole", "bigdick69", "d1ck", "cocksucker", "n1gg3r", "nigga",
    "s3xy", "pussy", "xx_porn_xx", "b1tch", "hitler", "cum_1", "rape", "puta", "hijo_de_puta", "coño", "mierda", "Merde", "Arschloch", "cazzo", "caralho", "хуй", "Сука", "شرموطة", "मादरचोद", "চোদা", "傻逼", "1488", "hugedick", "mydick", "ohshit", "nigger", "niggaz", "viado"];
  expect(bad.filter(isClean)).toEqual([]);
});
test("ordinary names are fine", () => {
  const ok = ["pedro_123", "pedro", "Ana María", "小明", "Leo 🛵", "Cassandra", "classic_55", "Dickinson", "Emily Dickinson", "Hancock", "peacock", "Essex", "Yoshito", "Satoshi", "Ashitaka",
    "Open Island", "Push it", "Dennis", "Computadora", "Diputado", "Calculo", "grapes", "Canal", "analyst", "Janus", "Nigeria", "Niger", "Nazir", "Torpedo", "therapist", "Scunthorpe", "Kike", "Isis", "Titan", "Asuka", "Wristwatch",
    "cucumber", "Cumberland", "Unique", "Penelope", "penne", "Poornima", "Vergara", "document", "raccoon", "Swank", "Shoes", "Lisa", "Ассоль", "Александр", "Екатерина", "Иван", "محمد", "نيكولاس", "राहुल", "लंडन", "রাহুল", "عائشة", "فاطمة", "mike1969", "ana_55", "Bass Player", "Class A", "bi_ts", "Paul", "Paula", "Konrad", "Nguyen Phuc", "Phuc", "José", "Sébastien", "Assia", "Hassan", "Massimo", "Kinoshita", "Takeshita", "Burdick", "Lifshitz", "Aviador", "coñac", "Huesos", "Pennison", "Vesperman", "Whittler"];
  expect(ok.filter((n) => !isClean(n))).toEqual([]);
});
