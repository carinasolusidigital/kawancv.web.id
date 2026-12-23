import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
// The app's confirm dialog (src/components/dashboard/dialog.jsx): press its main button.
const confirmDialog = async (name = "Lanjutkan") => fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

import { clean, ListEditor } from "./dashboard/ui";

test("clean drops blank lines but keeps other values", () => {
  expect(clean({ tasks: [" a ", "", "  "], n: 1, items: [{ t: ["x", ""] }] })).toEqual({
    tasks: ["a"],
    n: 1,
    items: [{ t: ["x"] }],
  });
});

test("ListEditor adds, moves and removes items", async () => {
  let items = [{ title: "A" }, { title: "B" }];
  const onChange = (v) => (items = v);
  const ui = () => (
    <ListEditor items={items} onChange={onChange} fields={[{ key: "title", label: "Judul" }]}
      newItem={() => ({ title: "Baru" })} summary={(i) => i.title} />
  );
  const { rerender } = render(ui());

  fireEvent.click(screen.getAllByLabelText("Turun")[0]);
  expect(items.map((i) => i.title)).toEqual(["B", "A"]);

  rerender(ui());
  fireEvent.click(screen.getByText("Tambah"));
  expect(items[0].title).toBe("Baru");

  rerender(ui());
  fireEvent.click(screen.getAllByLabelText("Hapus")[0]);
  await confirmDialog();
  await waitFor(() => expect(items.length).toBe(2));
  expect(items.map((i) => i.title)).toEqual(["B", "A"]);
});
