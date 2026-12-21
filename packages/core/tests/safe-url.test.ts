import { describe, expect, it } from "vitest";
import { assertPublicHttpUrl, assertPublicOrLocalHttpUrl } from "../src/safe-url";

describe("JSON file URL checks", () => {
  it("rejects localhost for public verification", async () => {
    await expect(assertPublicHttpUrl("http://127.0.0.1:3000/u/andreas3")).rejects.toThrow(
      "private or local",
    );
    await expect(assertPublicHttpUrl("http://localhost:3000/u/andreas3")).rejects.toThrow(
      "not allowed",
    );
  });

  it("allows localhost for local testing", async () => {
    await expect(assertPublicOrLocalHttpUrl("http://127.0.0.1:3000/u/andreas3")).resolves.toMatchObject({
      hostname: "127.0.0.1",
    });
    await expect(assertPublicOrLocalHttpUrl("http://localhost:3000/u/andreas3")).resolves.toMatchObject({
      hostname: "localhost",
    });
  });

  it("still rejects other private addresses during local testing", async () => {
    await expect(assertPublicOrLocalHttpUrl("http://192.168.1.10/habits.json")).rejects.toThrow(
      "private or local",
    );
    await expect(assertPublicOrLocalHttpUrl("http://169.254.169.254/latest")).rejects.toThrow(
      "private or local",
    );
  });
});
