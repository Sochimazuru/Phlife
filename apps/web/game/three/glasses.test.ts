// Glasses arms run from the hinge (beside the lens, in front of the eye) back to the ear, never forward.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { templeArm } from "./people";

describe("glasses arms", () => {
  it("reach from the hinge back to the ear on both sides", () => {
    for (const sx of [1, -1]) {
      const hinge = new THREE.Vector3(sx * 0.05, 1.62, 0.09); // the face is +Z
      const ear = new THREE.Vector3(sx * 0.07, 1.61, 0.0);
      const g = templeArm(hinge, ear);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      // Nothing in front of the hinge, and the far end reaches the ear.
      expect(b.max.z).toBeLessThanOrEqual(hinge.z + 0.003);
      expect(b.min.z).toBeLessThanOrEqual(ear.z + 0.003);
      expect(b.min.z).toBeGreaterThanOrEqual(ear.z - 0.003);
      expect(Math.sign((b.min.x + b.max.x) / 2)).toBe(sx);
    }
  });
});
