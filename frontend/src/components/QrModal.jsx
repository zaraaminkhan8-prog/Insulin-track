import React, { useRef } from "react";
import { QRCodeCanvas } from "qrcode.react";

export default function QrModal({ batchId, onClose }) {
  const qrWrapRef = useRef(null);
  if (!batchId) return null;

  const verifyUrl = `${window.location.origin}/?batch=${encodeURIComponent(
    batchId
  )}`;

  const handleDownload = () => {
    const canvas = qrWrapRef.current?.querySelector("canvas");
    if (!canvas) return;
    const pngUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = pngUrl;
    link.download = `InsulinTrack-${batchId}.png`;
    link.click();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: "0 0 4px" }}>Batch QR Code</h3>
        <div className="mono" style={{ color: "#475569" }}>
          {batchId}
        </div>

        <div className="qr-frame" ref={qrWrapRef}>
          <QRCodeCanvas value={verifyUrl} size={210} includeMargin={true} />
        </div>

        <p
          style={{
            fontSize: "0.78rem",
            color: "#64748b",
            wordBreak: "break-all",
            margin: "0 0 16px",
          }}
        >
          {verifyUrl}
        </p>

        <div className="btn-group-2">
          <button className="btn btn-primary" onClick={handleDownload}>
            Download QR PNG
          </button>
          <button className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
