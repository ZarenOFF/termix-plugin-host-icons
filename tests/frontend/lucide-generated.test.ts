import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { OUTPUT, generate } from "../../scripts/generate-lucide.mjs";

describe("lucide.generated.ts", () => {
  it("matches scripts/generate-lucide.mjs", async () => {
    const expected = await generate();
    const actual = fs.readFileSync(OUTPUT, "utf8");
    expect(actual).toBe(expected);
  });
});
