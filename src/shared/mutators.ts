export type MutatorId = "low_grav" | "ice_world" | "turbo" | "glass_only" | "storm_fog";

export type MutatorDef = {
    id: MutatorId;
    label: string;
    shortHint: string;
};

export type MutatorPhysics = {
    gravityMult: number;
    accelMult: number;
    maxSpeedMult: number;
    boostCapAdd: number;
    allIce: boolean;
    glassOnly: boolean;
    stormFog: boolean;
};

export const MUTATORS: MutatorDef[] = [
    { id: "low_grav", label: "Low Grav", shortHint: "55% gravity — huge air time" },
    { id: "ice_world", label: "Ice World", shortHint: "Low-grip drifting everywhere" },
    { id: "turbo", label: "Turbo", shortHint: "1.25× speed and acceleration" },
    { id: "glass_only", label: "Glass Only", shortHint: "Morph locked to Glass" },
    { id: "storm_fog", label: "Storm Fog", shortHint: "Thick storm fog and rain" },
];

export function hasMutator(active: MutatorId[], id: MutatorId): boolean {
    for (let i = 0; i < active.length; i += 1) {
        if (active[i] === id) {
            return true;
        }
    }
    return false;
}

export function toggleMutatorId(active: MutatorId[], id: MutatorId): MutatorId[] {
    const out: MutatorId[] = [];
    let found = false;
    for (let i = 0; i < active.length; i += 1) {
        const cur = active[i]!;
        if (cur === id) {
            found = true;
        } else {
            out.push(cur);
        }
    }
    if (!found) {
        out.push(id);
    }
    return out;
}

export function computeMutatorPhysics(active: MutatorId[]): MutatorPhysics {
    const lowGrav = hasMutator(active, "low_grav");
    const turbo = hasMutator(active, "turbo");
    return {
        gravityMult: lowGrav ? 0.55 : 1.0,
        accelMult: turbo ? 1.25 : 1.0,
        maxSpeedMult: turbo ? 1.25 : 1.0,
        boostCapAdd: turbo ? 2.6 : 0.0,
        allIce: hasMutator(active, "ice_world"),
        glassOnly: hasMutator(active, "glass_only"),
        stormFog: hasMutator(active, "storm_fog"),
    };
}
