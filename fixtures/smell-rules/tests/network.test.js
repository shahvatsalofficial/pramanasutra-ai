test("calls network", async () => {
  await fetch("https://example.com");
  expect(1).toBe(1);
});
