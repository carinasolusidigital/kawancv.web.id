import { parseCsv, slugify, studentRows, toCsv } from "./csv";

test("parses quoted fields, escaped quotes, CRLF and Excel's semicolons", () => {
  expect(parseCsv('nama,email\r\n"Siti, S.Kom","s@x.id"\r\n"Budi ""B""",b@x.id\r\n\r\n')).toEqual([["nama", "email"], ["Siti, S.Kom", "s@x.id"], ['Budi "B"', "b@x.id"]]);
  expect(parseCsv("\uFEFFNama;Email;Jurusan\nAndi;a@x.id;TKJ")).toEqual([["Nama", "Email", "Jurusan"], ["Andi", "a@x.id", "TKJ"]]);
});

test("round-trips through toCsv", () => {
  const rows = [["a", 'b "c"'], ["x,y", "z\nw"]];
  expect(parseCsv(toCsv(rows))).toEqual(rows);
});

test("student rows: column names in Indonesian or English, slug from the name", () => {
  const rows = studentRows(parseCsv("Nama;Email;Jurusan;Alamat\nSiti Nur'aini;s@x.id;TKJ;\nAndré Ö;;;ANDRE-1\n;kosong@x.id;;"));
  expect(rows).toEqual([
    { name: "Siti Nur'aini", email: "s@x.id", role: "TKJ", slug: "siti-nuraini" },
    { name: "André Ö", email: "", role: "", slug: "andre-1" },
  ]);
  expect(() => studentRows([["email"], ["a@x.id"]])).toThrow(/nama/);
  expect(slugify("x".repeat(40) + " y")).toHaveLength(30);
});
