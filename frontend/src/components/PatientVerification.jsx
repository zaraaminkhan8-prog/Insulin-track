import React, { useState, useEffect, useRef } from "react";
import { Html5Qrcode } from "html5-qrcode";
import {
  ROLE_LABELS,
  formatTemp,
  formatTimestamp,
  shortAddress,
  getReadOnlyContract,
  parseContractError,
} from "../utils/blockchain";

export default function PatientVerification({ initialBatchId }) {
  const [searchId, setSearchId] = useState(initialBatchId || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState("");
  const scannerRef = useRef(null);

  const extractBatchId = (rawText) => {
    const trimmed = (rawText || "").trim();
    try {
      if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
        const url = new URL(trimmed);
        const param = url.searchParams.get("batch");
        if (param) return param.trim();
      }
    } catch {
      // Fall back to raw text
    }
    return trimmed;
  };

  const verifyBatch = async (rawBatchId) => {
    const id = extractBatchId(rawBatchId);
    if (!id) {
      setError("Please enter a Batch ID or scan a QR code.");
      setResult(null);
      return;
    }

    setSearchId(id);
    setLoading(true);
    setError("");
    setResult(null);

    try {
      const contract = getReadOnlyContract();
      const [batch, pending] = await contract.getBatch(id);
      const [handovers, readings] = await contract.getHistory(id);
      const allCompanies = await contract.getAllCompanies();

      const companyMap = {};
      allCompanies.forEach((c) => {
        companyMap[c.wallet.toLowerCase()] = {
          wallet: c.wallet,
          name: c.name,
          role: Number(c.role),
          verified: c.verified,
        };
      });

      setResult({
        batch: {
          batchId: batch.batchId,
          manufacturer: batch.manufacturer,
          createdAt: Number(batch.createdAt),
          minTempTenths: Number(batch.minTempTenths),
          maxTempTenths: Number(batch.maxTempTenths),
          currentHolder: batch.currentHolder,
          status: Number(batch.status),
          handoverCount: Number(batch.handoverCount),
          tempReadingCount: Number(batch.tempReadingCount),
        },
        pending: {
          from: pending.from,
          to: pending.to,
          initiatedAt: Number(pending.initiatedAt),
          pending: pending.pending,
        },
        handovers: handovers.map((h) => ({
          from: h.from,
          to: h.to,
          initiatedAt: Number(h.initiatedAt),
          confirmedAt: Number(h.confirmedAt),
        })),
        readings: readings.map((r) => ({
          tempTenths: Number(r.tempTenths),
          timestamp: Number(r.timestamp),
          recordedBy: r.recordedBy,
          sensorId: r.sensorId,
          isSimulated: r.isSimulated,
          note: r.note,
          outOfRange: r.outOfRange,
        })),
        companyMap,
      });
    } catch (err) {
      const msg = parseContractError(err);
      if (msg.toLowerCase().includes("batch does not exist")) {
        setError(`Batch "${id}" was not found on the InsulinTrack ledger.`);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialBatchId) {
      verifyBatch(initialBatchId);
    }
  }, [initialBatchId]);

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setScannerOpen(false);
  };

  useEffect(() => {
    if (!scannerOpen) return;

    let cancelled = false;
    const startCamera = async () => {
      setScannerError("");
      try {
        const html5Qr = new Html5Qrcode("patient-qr-reader");
        scannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          async (decodedText) => {
            if (cancelled) return;
            await stopScanner();
            verifyBatch(decodedText);
          },
          () => {
            // Ignore per-frame decode misses
          }
        );
      } catch (err) {
        if (!cancelled) {
          setScannerError(
            "Camera unavailable or permission denied. Please enter the Batch ID manually below."
          );
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (scannerRef.current) {
        try {
          if (scannerRef.current.isScanning) {
            scannerRef.current.stop().catch(() => {});
          }
        } catch {
          // Ignore
        }
      }
    };
  }, [scannerOpen]);

  const formatParty = (addr, companyMap) => {
    if (!addr) return "—";
    const c = companyMap[addr.toLowerCase()];
    if (c) return `${c.name} (${ROLE_LABELS[c.role]})`;
    return shortAddress(addr);
  };

  const outOfRangeReadings =
    result?.readings.filter((r) => r.outOfRange) || [];

  return (
    <div className="patient-container">
      {/* Search & QR Scan Card */}
      <div className="card section-block">
        <div className="card-header">
          <div>
            <h2 className="card-title">Patient Batch Verification</h2>
            <p className="helper-text" style={{ marginTop: 4 }}>
              No wallet, MetaMask, or login required. Read-only verification
              directly from the InsulinTrack blockchain.
            </p>
          </div>
          <span className="badge badge-neutral">Public Read-Only</span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            verifyBatch(searchId);
          }}
          style={{ display: "flex", gap: 10, flexWrap: "wrap" }}
        >
          <input
            type="text"
            className="form-input"
            style={{ flex: 1, minWidth: 220 }}
            placeholder="Enter Batch ID (e.g. INS-2026-001)"
            value={searchId}
            onChange={(e) => setSearchId(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? "Verifying..." : "Verify Batch"}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => (scannerOpen ? stopScanner() : setScannerOpen(true))}
          >
            {scannerOpen ? "Close Scanner" : "Scan QR Code"}
          </button>
        </form>

        {scannerOpen && (
          <div
            style={{
              marginTop: 16,
              padding: 16,
              borderRadius: 10,
              background: "#f8fafc",
              border: "1px solid #cbd5e1",
              textAlign: "center",
            }}
          >
            <div
              id="patient-qr-reader"
              style={{ maxWidth: 340, margin: "0 auto" }}
            />
            {scannerError && (
              <p style={{ color: "var(--red-700)", fontSize: "0.86rem" }}>
                {scannerError}
              </p>
            )}
          </div>
        )}
      </div>

      {error && <div className="banner banner-error">{error}</div>}

      {result && (
        <div>
          {/* Large Obvious Verdict */}
          {result.batch.status === 0 ? (
            <div className="verdict-banner verdict-safe">
              <h2 className="verdict-title">SAFE</h2>
              <p className="verdict-subtitle">
                All recorded cold-chain temperatures for batch{" "}
                <strong>{result.batch.batchId}</strong> remained within the
                permitted {formatTemp(result.batch.minTempTenths)} –{" "}
                {formatTemp(result.batch.maxTempTenths)} range.
              </p>
            </div>
          ) : (
            <div className="verdict-banner verdict-unsafe">
              <h2 className="verdict-title">
                NOT SAFE – TEMPERATURE COMPROMISED
              </h2>
              <p className="verdict-subtitle">
                Batch <strong>{result.batch.batchId}</strong> experienced
                out-of-range temperature exposure outside{" "}
                {formatTemp(result.batch.minTempTenths)} –{" "}
                {formatTemp(result.batch.maxTempTenths)} and is permanently
                marked compromised. Do not use this insulin batch.
              </p>
              {outOfRangeReadings.length > 0 && (
                <div
                  style={{
                    marginTop: 12,
                    padding: "10px 14px",
                    background: "#ffffff",
                    borderRadius: 8,
                    border: "1px solid var(--red-300)",
                    display: "inline-block",
                    textAlign: "left",
                    fontSize: "0.88rem",
                  }}
                >
                  <strong>Compromising Incident:</strong>{" "}
                  {formatTemp(outOfRangeReadings[0].tempTenths)} recorded at{" "}
                  {formatTimestamp(outOfRangeReadings[0].timestamp)} (Sensor:{" "}
                  <span className="mono">{outOfRangeReadings[0].sensorId}</span>
                  )
                  {outOfRangeReadings[0].note && (
                    <div>Reason: {outOfRangeReadings[0].note}</div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Batch Metadata */}
          <div className="card section-block">
            <h3 className="card-title" style={{ marginBottom: 14 }}>
              Batch Details
            </h3>
            <div className="patient-meta-grid">
              <div className="meta-item">
                <div className="meta-label">Batch ID</div>
                <div className="meta-value mono">{result.batch.batchId}</div>
              </div>
              <div className="meta-item">
                <div className="meta-label">Manufacturer</div>
                <div className="meta-value">
                  {formatParty(result.batch.manufacturer, result.companyMap)}
                </div>
              </div>
              <div className="meta-item">
                <div className="meta-label">Registration Date</div>
                <div className="meta-value">
                  {formatTimestamp(result.batch.createdAt)}
                </div>
              </div>
              <div className="meta-item">
                <div className="meta-label">Permitted Temperature Range</div>
                <div className="meta-value">
                  {formatTemp(result.batch.minTempTenths)} –{" "}
                  {formatTemp(result.batch.maxTempTenths)}
                </div>
              </div>
              <div className="meta-item">
                <div className="meta-label">Current Supply-Chain Holder</div>
                <div className="meta-value">
                  {formatParty(result.batch.currentHolder, result.companyMap)}
                </div>
              </div>
              <div className="meta-item">
                <div className="meta-label">Handovers / Readings</div>
                <div className="meta-value">
                  {result.batch.handoverCount} handovers •{" "}
                  {result.batch.tempReadingCount} readings
                </div>
              </div>
            </div>
          </div>

          {/* Journey & Temperature History */}
          <div className="details-grid-2">
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Complete Supply-Chain Journey</h3>
              </div>
              <ul className="timeline-list">
                <li className="timeline-item">
                  <span className="timeline-dot safe" />
                  <div className="timeline-title">
                    Manufactured & Registered by{" "}
                    {formatParty(result.batch.manufacturer, result.companyMap)}
                  </div>
                  <div className="timeline-meta">
                    {formatTimestamp(result.batch.createdAt)}
                  </div>
                </li>
                {result.handovers.map((h, idx) => (
                  <li className="timeline-item" key={idx}>
                    <span className="timeline-dot" />
                    <div className="timeline-title">
                      {formatParty(h.from, result.companyMap)} →{" "}
                      {formatParty(h.to, result.companyMap)}
                    </div>
                    <div className="timeline-meta">
                      Confirmed: {formatTimestamp(h.confirmedAt)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Temperature Reading History</h3>
              </div>
              {result.readings.length === 0 ? (
                <p style={{ color: "#64748b", fontSize: "0.88rem" }}>
                  No temperature readings recorded yet.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Temp</th>
                        <th>Sensor / Details</th>
                        <th>Status</th>
                        <th>Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.readings.map((r, idx) => (
                        <tr key={idx}>
                          <td>
                            <strong>{formatTemp(r.tempTenths)}</strong>
                          </td>
                          <td>
                            <div className="mono">{r.sensorId}</div>
                            {r.note && (
                              <div
                                style={{
                                  fontSize: "0.74rem",
                                  color: "#64748b",
                                }}
                              >
                                {r.note}
                              </div>
                            )}
                          </td>
                          <td>
                            <span
                              className={`badge ${
                                r.outOfRange
                                  ? "badge-compromised"
                                  : "badge-safe"
                              }`}
                            >
                              {r.outOfRange ? "Out of Range" : "In Range"}
                            </span>
                          </td>
                          <td style={{ fontSize: "0.8rem" }}>
                            {formatTimestamp(r.timestamp)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
