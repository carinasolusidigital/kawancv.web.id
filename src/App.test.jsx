import { render, screen, fireEvent } from "@testing-library/react";
import App from "./App";

test("renders profile and filters portfolio", async () => {
  render(<App />);
  expect((await screen.findAllByText("Nama Anda")).length).toBeGreaterThan(0);
  const all = screen.getAllByRole("article").length;
  fireEvent.click(screen.getByRole("tab", { name: "Mobile" }));
  const mobile = screen.getAllByRole("article").length;
  expect(mobile).toBeGreaterThan(0);
  expect(mobile).toBeLessThan(all);
});
