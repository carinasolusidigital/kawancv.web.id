import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, Form, Modal } from "react-bootstrap";

// The app's own confirm/prompt/alert (native dialogs look out of place, and some in-app browsers block them).
// ask(text) -> true/false; ask(text, { input: "default" }) -> the typed text or null (rows: n = multi-line); ask(text, { alert: true }).
export function ask(text, { input, rows, alert = false, ok = alert ? "OK" : "Lanjutkan" } = {}) {
  return new Promise((resolve) => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const done = (value) => {
      resolve(value);
      setTimeout(() => (root.unmount(), host.remove()));
    };
    root.render(<Ask text={text} input={input} rows={rows} alert={alert} ok={ok} done={done} />);
  });
}

const MAX_TEXT = 2000; // app_feedback.message limit

function Ask({ text, input, rows, alert, ok, done }) {
  const [show, setShow] = useState(true);
  const [value, setValue] = useState(input ?? "");
  const close = (v) => (setShow(false), done(v));
  const cancel = () => close(input === undefined ? false : null);
  return (
    // Multi-line text takes effort: a tap outside must not throw it away (Batal and Esc still close).
    <Modal show={show} onHide={alert ? () => close(true) : cancel} backdrop={rows ? "static" : true} centered>
      <Form onSubmit={(e) => (e.preventDefault(), close(input === undefined ? true : value))}>
        <Modal.Body>
          <p className="mb-0" style={{ whiteSpace: "pre-line" }}>{text}</p>
          {input !== undefined && <Form.Control className="mt-3" as={rows ? "textarea" : "input"} rows={rows} maxLength={rows ? MAX_TEXT : undefined} value={value} onChange={(e) => setValue(e.target.value)} aria-label={text} autoFocus />}
          {rows && <div className="small text-muted text-end mt-1">{value.length}/{MAX_TEXT}</div>}
        </Modal.Body>
        <Modal.Footer>
          {!alert && <Button variant="light" onClick={cancel}>Batal</Button>}
          <Button type="submit" variant="primary" autoFocus={input === undefined} disabled={!!rows && !value.trim()}>{ok}</Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}
