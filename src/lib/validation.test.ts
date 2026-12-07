import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { signInSchema, signUpSchema } from "./validation";

describe("auth validation", () => {
  it("accepts valid login credentials", () => {
    assert.equal(signInSchema.safeParse({ email: "persona@example.com", password: "secreto" }).success, true);
  });

  it("rejects malformed email and short registration password", () => {
    assert.equal(signUpSchema.safeParse({ fullName: "Nombre Apellido", email: "no-es-email", password: "corta" }).success, false);
  });

  it("requires a name when registering", () => {
    assert.equal(signUpSchema.safeParse({ fullName: " ", email: "persona@example.com", password: "clave-segura" }).success, false);
  });
});
