import { fireEvent, screen, waitFor } from "@testing-library/react";
import { ask } from "./dialog";

test("ask: Batal gives false, a prompt gives the typed text, and the dialog goes away", async () => {
  const no = ask("Hapus?");
  fireEvent.click(await screen.findByRole("button", { name: "Batal" }));
  expect(await no).toBe(false);

  const note = ask("Alasan?", { input: "awal", ok: "Tolak" });
  fireEvent.change(await screen.findByLabelText("Alasan?"), { target: { value: "Dana belum masuk" } });
  fireEvent.click(screen.getByRole("button", { name: "Tolak" }));
  expect(await note).toBe("Dana belum masuk");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("ask with rows gives a multi-line box", async () => {
  const text = ask("Masukan?", { input: "", rows: 5, ok: "Kirim" });
  const box = await screen.findByLabelText("Masukan?");
  expect(box.tagName).toBe("TEXTAREA");
  fireEvent.change(box, { target: { value: "baris 1\nbaris 2" } });
  fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
  expect(await text).toBe("baris 1\nbaris 2");
});
