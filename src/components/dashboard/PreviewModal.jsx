import React, { useEffect, useState } from "react";
import { Button } from "react-bootstrap";

const devices = [
  { id: "desktop", icon: "bi-display", label: "Desktop", width: "100%" },
  { id: "tablet", icon: "bi-tablet", label: "Tablet", width: "820px" },
  { id: "mobile", icon: "bi-phone", label: "HP", width: "390px" },
];

export default function PreviewModal({ title, lang, onClose, onApply }) {
  const src = lang === "en" ? "/?preview=1&lang=en" : "/?preview=1";
  const [device, setDevice] = useState("desktop");
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  const width = devices.find((d) => d.id === device).width;
  return (
    <div className="preview-overlay" role="dialog" aria-modal="true" aria-label="Pratinjau situs">
      <div className="preview-bar">
        <strong className="preview-title"><i className="bi bi-eye"></i> {title}</strong>
        <div className="segmented dark">
          {devices.map((d) => (
            <button key={d.id} type="button" className={device === d.id ? "active" : ""} onClick={() => setDevice(d.id)} aria-label={d.label} title={d.label}>
              <i className={`bi ${d.icon}`}></i> <span>{d.label}</span>
            </button>
          ))}
        </div>
        <div className="d-flex gap-2">
          {onApply && (
            <Button size="sm" className="btn-save" onClick={onApply}>
              <i className="bi bi-check2"></i> Gunakan
            </Button>
          )}
          <a href={src} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-light" title="Buka di tab baru">
            <i className="bi bi-box-arrow-up-right"></i>
          </a>
          <Button size="sm" variant="light" onClick={onClose} aria-label="Tutup pratinjau">
            <i className="bi bi-x-lg"></i>
          </Button>
        </div>
      </div>
      <div className="preview-stage">
        <iframe src={src} title="Pratinjau situs" className="preview-frame" style={{ width }} />
      </div>
    </div>
  );
}
