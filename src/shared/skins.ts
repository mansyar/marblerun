export type MarbleSkin = {
    id: string;
    name: string;
    swatch: string;
    deepA: number;
    deepB: number;
    swirl: number;
    stripe: number;
    accent: number;
};

export const MARBLE_SKINS: MarbleSkin[] = [
    {
        id: "cobalt",
        name: "Cobalt",
        swatch: "linear-gradient(135deg, #1038b8 0%, #24c7ff 58%, #fff4d2 100%)",
        deepA: 0x061f8f,
        deepB: 0x0f3dd1,
        swirl: 0x24c7ff,
        stripe: 0xfaf0d1,
        accent: 0xff8f29,
    },
    {
        id: "ember",
        name: "Ember",
        swatch: "linear-gradient(135deg, #4b0f1b 0%, #ff5a26 58%, #ffe7a8 100%)",
        deepA: 0x3b0b16,
        deepB: 0x7c1c1e,
        swirl: 0xff5a26,
        stripe: 0xfff0d0,
        accent: 0xffc83b,
    },
    {
        id: "jade",
        name: "Jade",
        swatch: "linear-gradient(135deg, #064e3b 0%, #2ee6b0 58%, #f0fff4 100%)",
        deepA: 0x053d30,
        deepB: 0x0d7a5c,
        swirl: 0x2ee6b0,
        stripe: 0xf2fff5,
        accent: 0xffaa44,
    },
    {
        id: "opal",
        name: "Opal",
        swatch: "linear-gradient(135deg, #3c1f6e 0%, #e066c8 58%, #fdf2ff 100%)",
        deepA: 0x341963,
        deepB: 0x6231a8,
        swirl: 0xe66bd0,
        stripe: 0xfdf0ff,
        accent: 0xffcf4f,
    },
    {
        id: "obsidian",
        name: "Obsidian",
        swatch: "linear-gradient(135deg, #1b2230 0%, #86a4cc 58%, #ffd15c 100%)",
        deepA: 0x161b26,
        deepB: 0x2f3b52,
        swirl: 0x8bb0de,
        stripe: 0xf5f8ff,
        accent: 0xffc83d,
    },
    {
        id: "solar",
        name: "Solar Crown",
        swatch: "linear-gradient(135deg, #59160a 0%, #ff9914 55%, #fff5b8 100%)",
        deepA: 0x4f1208,
        deepB: 0x9c2810,
        swirl: 0xffb326,
        stripe: 0xfff8d6,
        accent: 0xffe45e,
    },
    {
        id: "aurora",
        name: "Aurora",
        swatch: "linear-gradient(135deg, #0b3c5d 0%, #48ffc4 48%, #c084ff 100%)",
        deepA: 0x09314f,
        deepB: 0x2b1e6b,
        swirl: 0x48ffc4,
        stripe: 0xf2fbff,
        accent: 0xc880ff,
    },
    {
        id: "celestial",
        name: "Celestial",
        swatch: "linear-gradient(135deg, #10164a 0%, #ffcf5c 52%, #fff8e6 100%)",
        deepA: 0x0d123d,
        deepB: 0x29327a,
        swirl: 0xffd15c,
        stripe: 0xfffaf0,
        accent: 0x7ce8ff,
    },
    {
        id: "prism_crown",
        name: "Prism Crown",
        swatch: "linear-gradient(135deg, #3a0f5c 0%, #4cf5ff 46%, #ff82c8 100%)",
        deepA: 0x2b0a47,
        deepB: 0x1e4c78,
        swirl: 0x4cf5ff,
        stripe: 0xfff2fb,
        accent: 0xff7cc8,
    },
];

export function findMarbleSkin(id: string): MarbleSkin {
    for (const sk of MARBLE_SKINS) {
        if (sk.id === id) {
            return sk;
        }
    }
    return MARBLE_SKINS[0]!;
}
