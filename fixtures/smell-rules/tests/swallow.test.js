test("swallows", () => {
  try { throw new Error("x"); } catch {}
  expect(1).toBe(1);
});
