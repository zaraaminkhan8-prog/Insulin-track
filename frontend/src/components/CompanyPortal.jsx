import React, { useState, useEffect } from "react";
import {
  ROLE_LABELS,
  STATUS_LABELS,
  formatTemp,
  formatTimestamp,
  shortAddress,
  parseContractError,
  getWriteContract,
} from "../utils/blockchain";
import QrModal from "./QrModal";

export default function CompanyPortal({
  activeAddress,
  useMetaMask,
  localAccountIndex,
  companies,
  batches,
  selectedBatchId,
  setSelectedBatchId,
  selectedBatchDetails,
  batchEvents,
  adminAddress,
  onRefresh,
  notify,
}) {
  // Card 1: Register Batch
  const [newBatchId, setNewBatchId] = useState("INS-2026-001");
  const [minTemp, setMinTemp] = useState("2.0");
  const [maxTemp, setMaxTemp] = useState("8.0");
  const [regLoading, setRegLoading] = useState(false);

  // Card 2: Handover
  const [handoverBatchId, setHandoverBatchId] = useState("");
  const [receiverAddr, setReceiverAddr] = useState("");
  const [handoverLoading, setHandoverLoading] = useState(false);

  // Card 3: Temperature Log & Simulator
  const [tempBatchId, setTempBatchId] = useState("");
  const [tempInput, setTempInput] = useState("4.5");
  const [sensorId, setSensorId] = useState("SIM-SENSOR-01");
  const [tempLoading, setTempLoading] = useState(false);

  // Admin: Register Company
  const [compAddr, setCompAddr] = useState("");
  const [compName, setCompName] = useState("");
  const [compRole, setCompRole] = useState("1");
  const [compLoading, setCompLoading] = useState(false);

  // QR Modal
  const [qrBatchId, setQrBatchId] = useState("");

  useEffect(() => {
    if (batches.length > 0) {
      if (!handoverBatchId || !batches.some((b) => b.batchId === handoverBatchId)) {
        setHandoverBatchId(batches[0].batchId);
      }
      if (!tempBatchId || !batches.some((b) => b.batchId === tempBatchId)) {
        setTempBatchId(batches[0].batchId);
      }
    }
  }, [batches]);

  const companyMap = {};
  companies.forEach((c) => {
    companyMap[c.wallet.toLowerCase()] = c;
  });

  const formatCompanyLabel = (addr) => {
    if (!addr) return "—";
    const c = companyMap[addr.toLowerCase()];
    if (c) {
      return `${c.name} (${ROLE_LABELS[c.role]})`;
    }
    return shortAddress(addr);
  };

  const activeCompany = activeAddress
    ? companyMap[activeAddress.toLowerCase()]
    : null;
  const isAdmin =
    activeAddress &&
    adminAddress &&
    activeAddress.toLowerCase() === adminAddress.toLowerCase();

  const verifiedCompanies = companies.filter((c) => c.verified);

  const handoverBatch = batches.find((b) => b.batchId === handoverBatchId);
  const tempBatch = batches.find((b) => b.batchId === tempBatchId);

  // Overview stats
  const totalBatches = batches.length;
  const safeBatches = batches.filter((b) => b.status === 0).length;
  const compromisedBatches = batches.filter((b) => b.status === 1).length;
  const pendingHandoversCount = batches.filter((b) => b.pending?.pending).length;

  const handleRegisterBatch = async (e) => {
    e.preventDefault();
    if (!newBatchId.trim()) {
      notify("error", "Please enter a Batch ID.");
      return;
    }
    setRegLoading(true);
    try {
      const contract = await getWriteContract({ useMetaMask, localAccountIndex });
      const minTenths = Math.round(parseFloat(minTemp) * 10);
      const maxTenths = Math.round(parseFloat(maxTemp) * 10);
      const tx = await contract.registerBatch(
        newBatchId.trim(),
        minTenths,
        maxTenths
      );
      const receipt = await tx.wait();
      notify(
        "success",
        `Batch ${newBatchId.trim()} registered on-chain! Tx: ${receipt.hash.slice(
          0,
          14
        )}...`
      );
      setSelectedBatchId(newBatchId.trim());
      setHandoverBatchId(newBatchId.trim());
      setTempBatchId(newBatchId.trim());
      await onRefresh(newBatchId.trim());
    } catch (err) {
      notify("error", parseContractError(err));
    } finally {
      setRegLoading(false);
    }
  };

  const handleInitiateHandover = async (e) => {
    e.preventDefault();
    if (!handoverBatchId || !receiverAddr) {
      notify("error", "Select both a batch and a verified receiving company.");
      return;
    }
    setHandoverLoading(true);
    try {
      const contract = await getWriteContract({ useMetaMask, localAccountIndex });
      const tx = await contract.recordHandover(handoverBatchId, receiverAddr);
      const receipt = await tx.wait();
      notify(
        "success",
        `Handover initiated for ${handoverBatchId}. Tx: ${receipt.hash.slice(
          0,
          14
        )}...`
      );
      await onRefresh(handoverBatchId);
    } catch (err) {
      notify("error", parseContractError(err));
    } finally {
      setHandoverLoading(false);
    }
  };

  const handleConfirmHandover = async () => {
    if (!handoverBatchId) return;
    setHandoverLoading(true);
    try {
      const contract = await getWriteContract({ useMetaMask, localAccountIndex });
      const tx = await contract.confirmHandover(handoverBatchId);
      const receipt = await tx.wait();
      notify(
        "success",
        `Receipt confirmed for ${handoverBatchId}! Tx: ${receipt.hash.slice(
          0,
          14
        )}...`
      );
      await onRefresh(handoverBatchId);
    } catch (err) {
      notify("error", parseContractError(err));
    } finally {
      setHandoverLoading(false);
    }
  };

  const submitTempReading = async (tempCelsius, isSimulated, note) => {
    if (!tempBatchId) {
      notify("error", "Please select a batch first.");
      return;
    }
    if (!sensorId.trim()) {
      notify("error", "Please enter a Sensor Device ID.");
      return;
    }
    setTempLoading(true);
    try {
      const contract = await getWriteContract({ useMetaMask, localAccountIndex });
      const tempTenths = Math.round(parseFloat(tempCelsius) * 10);
      const tx = await contract.recordTemperature(
        tempBatchId,
        tempTenths,
        sensorId.trim(),
        isSimulated,
        note
      );
      const receipt = await tx.wait();
      notify(
        "success",
        `Temperature ${Number(tempCelsius).toFixed(
          1
        )}°C recorded for ${tempBatchId}. Tx: ${receipt.hash.slice(0, 14)}...`
      );
      setSelectedBatchId(tempBatchId);
      await onRefresh(tempBatchId);
    } catch (err) {
      notify("error", parseContractError(err));
    } finally {
      setTempLoading(false);
    }
  };

  const handleSubmitManualTemp = (e) => {
    e.preventDefault();
    submitTempReading(tempInput, false, "Manual company sensor reading");
  };

  const handleSimulateNormal = () => {
    setTempInput("4.5");
    submitTempReading(
      4.5,
      true,
      "[SIMULATED DATA] Normal cold-chain reading (4.5°C)"
    );
  };

  const handleSimulateHot = () => {
    setTempInput("15.0");
    submitTempReading(
      15.0,
      true,
      "[SIMULATED DATA] Overheating incident: 15.0°C sustained for 3 hours"
    );
  };

  const handleRegisterCompany = async (e) => {
    e.preventDefault();
    if (!compAddr.trim() || !compName.trim()) {
      notify("error", "Enter wallet address and company name.");
      return;
    }
    setCompLoading(true);
    try {
      const contract = await getWriteContract({ useMetaMask, localAccountIndex });
      const tx = await contract.setCompany(
        compAddr.trim(),
        compName.trim(),
        Number(compRole),
        true
      );
      const receipt = await tx.wait();
      notify(
        "success",
        `Company ${compName.trim()} registered! Tx: ${receipt.hash.slice(
          0,
          14
        )}...`
      );
      setCompAddr("");
      setCompName("");
      await onRefresh();
    } catch (err) {
      notify("error", parseContractError(err));
    } finally {
      setCompLoading(false);
    }
  };

  return (
    <div>
      {/* Three Main Action Cards */}
      <div className="cards-grid-3">
        {/* Card 1: Register Insulin Batch */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Register Insulin Batch</h2>
            <span className="card-badge">Manufacturer Only</span>
          </div>

          <form onSubmit={handleRegisterBatch}>
            <div className="form-group">
              <label className="form-label">Batch ID</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. INS-2026-001"
                value={newBatchId}
                onChange={(e) => setNewBatchId(e.target.value)}
              />
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Min Temp (°C)</label>
                <input
                  type="number"
                  step="0.1"
                  className="form-input"
                  value={minTemp}
                  onChange={(e) => setMinTemp(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Max Temp (°C)</label>
                <input
                  type="number"
                  step="0.1"
                  className="form-input"
                  value={maxTemp}
                  onChange={(e) => setMaxTemp(e.target.value)}
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={regLoading}
            >
              {regLoading ? "Registering on Blockchain..." : "Register Batch"}
            </button>
          </form>

          <p className="helper-text">
            {activeCompany?.verified && activeCompany.role === 1
              ? `Signed in as verified Manufacturer: ${activeCompany.name}`
              : "Note: Only verified Manufacturer wallets can register new batches."}
          </p>
        </div>

        {/* Card 2: Supply-Chain Handover */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Supply-Chain Handover</h2>
            <span className="card-badge">2-Step Custody</span>
          </div>

          <form onSubmit={handleInitiateHandover}>
            <div className="form-group">
              <label className="form-label">Batch ID</label>
              <select
                className="form-select"
                value={handoverBatchId}
                onChange={(e) => setHandoverBatchId(e.target.value)}
              >
                {batches.length === 0 && <option value="">No batches yet</option>}
                {batches.map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.batchId} ({STATUS_LABELS[b.status]})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Verified Receiving Company</label>
              <select
                className="form-select"
                value={receiverAddr}
                onChange={(e) => setReceiverAddr(e.target.value)}
              >
                <option value="">Select receiving company...</option>
                {verifiedCompanies.map((c) => (
                  <option key={c.wallet} value={c.wallet}>
                    {c.name} — {ROLE_LABELS[c.role]}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={handoverLoading || batches.length === 0}
            >
              {handoverLoading ? "Processing..." : "Initiate Handover"}
            </button>
          </form>

          {handoverBatch?.pending?.pending ? (
            <div className="pending-box">
              <div>
                <strong>Pending Handover Confirmation</strong>
              </div>
              <div style={{ marginTop: 4 }}>
                From: {formatCompanyLabel(handoverBatch.pending.from)}
              </div>
              <div>To: {formatCompanyLabel(handoverBatch.pending.to)}</div>
              <div style={{ marginBottom: 8 }}>
                Initiated: {formatTimestamp(handoverBatch.pending.initiatedAt)}
              </div>
              <button
                type="button"
                className="btn btn-success btn-block"
                onClick={handleConfirmHandover}
                disabled={handoverLoading}
              >
                {handoverLoading ? "Confirming..." : "Confirm Receipt"}
              </button>
            </div>
          ) : (
            <div className="pending-box-empty">
              {handoverBatch
                ? `Current Holder: ${formatCompanyLabel(
                    handoverBatch.currentHolder
                  )} • Completed Handovers: ${handoverBatch.handoverCount}`
                : "Select a batch to view handover status."}
            </div>
          )}
        </div>

        {/* Card 3: Temperature Log & Sensor Simulator */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Temperature Log & Sensor Simulator</h2>
            <span className="card-badge">Cold Chain</span>
          </div>

          <form onSubmit={handleSubmitManualTemp}>
            <div className="form-group">
              <label className="form-label">Batch ID</label>
              <select
                className="form-select"
                value={tempBatchId}
                onChange={(e) => {
                  setTempBatchId(e.target.value);
                  setSelectedBatchId(e.target.value);
                }}
              >
                {batches.length === 0 && <option value="">No batches yet</option>}
                {batches.map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.batchId} ({STATUS_LABELS[b.status]})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Temperature (°C)</label>
                <input
                  type="number"
                  step="0.1"
                  className="form-input"
                  value={tempInput}
                  onChange={(e) => setTempInput(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Sensor Device ID</label>
                <input
                  type="text"
                  className="form-input"
                  value={sensorId}
                  onChange={(e) => setSensorId(e.target.value)}
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={tempLoading || batches.length === 0}
            >
              {tempLoading ? "Submitting..." : "Submit Reading"}
            </button>
          </form>

          <div className="btn-group-2">
            <button
              type="button"
              className="btn btn-success"
              onClick={handleSimulateNormal}
              disabled={tempLoading || batches.length === 0}
            >
              Simulate Normal (4.5°C)
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleSimulateHot}
              disabled={tempLoading || batches.length === 0}
            >
              Simulate Too Hot (15°C / 3h)
            </button>
          </div>

          <p className="helper-text">
            Simulated readings are labeled as simulated data on-chain. Overheating
            simulates 15.0°C exposure for 3 hours and permanently marks the batch
            COMPROMISED.
          </p>

          {tempBatch && (
            <div style={{ marginTop: 10, fontSize: "0.82rem" }}>
              Status:{" "}
              <span
                className={`badge ${
                  tempBatch.status === 0 ? "badge-safe" : "badge-compromised"
                }`}
              >
                {STATUS_LABELS[tempBatch.status]}
              </span>{" "}
              • Readings: {tempBatch.tempReadingCount}
            </div>
          )}
        </div>
      </div>

      {/* Section: Batch Overview */}
      <div className="section-block">
        <h3 className="section-heading">Batch Overview</h3>
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Total Batches</div>
            <div className="kpi-value">{totalBatches}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Safe Batches</div>
            <div className="kpi-value" style={{ color: "var(--green-700)" }}>
              {safeBatches}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Compromised Batches</div>
            <div className="kpi-value" style={{ color: "var(--red-700)" }}>
              {compromisedBatches}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Pending Handovers</div>
            <div className="kpi-value" style={{ color: "var(--amber-700)" }}>
              {pendingHandoversCount}
            </div>
          </div>
        </div>
      </div>

      {/* Section: Registered Companies */}
      <div className="section-block card">
        <div className="card-header">
          <h3 className="card-title">Registered Companies</h3>
          <span className="card-badge">
            {companies.length} Verified Entities
          </span>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Company Name</th>
                <th>Wallet Address</th>
                <th>Role</th>
                <th>Verification Status</th>
              </tr>
            </thead>
            <tbody>
              {companies.length === 0 ? (
                <tr>
                  <td colSpan="4" style={{ color: "#64748b" }}>
                    No companies registered on-chain yet.
                  </td>
                </tr>
              ) : (
                companies.map((c) => (
                  <tr key={c.wallet}>
                    <td>
                      <strong>{c.name}</strong>
                    </td>
                    <td className="mono">{c.wallet}</td>
                    <td>{ROLE_LABELS[c.role]}</td>
                    <td>
                      <span
                        className={`badge ${
                          c.verified ? "badge-safe" : "badge-compromised"
                        }`}
                      >
                        {c.verified ? "Verified" : "Unverified"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {isAdmin && (
          <form
            onSubmit={handleRegisterCompany}
            style={{
              marginTop: 16,
              paddingTop: 14,
              borderTop: "1px solid #e2e8f0",
              display: "grid",
              gridTemplateColumns: "1.4fr 1.2fr 0.8fr auto",
              gap: 10,
              alignItems: "end",
            }}
          >
            <div>
              <label className="form-label">Admin: Wallet Address</label>
              <input
                type="text"
                className="form-input"
                placeholder="0x..."
                value={compAddr}
                onChange={(e) => setCompAddr(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label">Company Name</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Alpine BioPharma"
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label">Role</label>
              <select
                className="form-select"
                value={compRole}
                onChange={(e) => setCompRole(e.target.value)}
              >
                <option value="1">Manufacturer</option>
                <option value="2">Distributor</option>
                <option value="3">Pharmacy</option>
              </select>
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={compLoading}
            >
              {compLoading ? "Saving..." : "Register Company"}
            </button>
          </form>
        )}
      </div>

      {/* Section: Batch History */}
      <div className="section-block card">
        <div className="card-header">
          <h3 className="card-title">Batch History</h3>
          <span className="card-badge">Click a row to inspect timeline</span>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Batch ID</th>
                <th>Manufacturer</th>
                <th>Current Holder</th>
                <th>Creation Date</th>
                <th>Temp Range</th>
                <th>Status</th>
                <th>QR Code</th>
              </tr>
            </thead>
            <tbody>
              {batches.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ color: "#64748b" }}>
                    No insulin batches registered yet. Register one using Card 1
                    above.
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr
                    key={b.batchId}
                    className={`clickable-row ${
                      selectedBatchId === b.batchId ? "selected-row" : ""
                    }`}
                    onClick={() => setSelectedBatchId(b.batchId)}
                  >
                    <td className="mono">
                      <strong>{b.batchId}</strong>
                    </td>
                    <td>{formatCompanyLabel(b.manufacturer)}</td>
                    <td>
                      {formatCompanyLabel(b.currentHolder)}
                      {b.pending?.pending && (
                        <div>
                          <span className="badge badge-pending">
                            Handover Pending
                          </span>
                        </div>
                      )}
                    </td>
                    <td>{formatTimestamp(b.createdAt)}</td>
                    <td>
                      {formatTemp(b.minTempTenths)} –{" "}
                      {formatTemp(b.maxTempTenths)}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          b.status === 0 ? "badge-safe" : "badge-compromised"
                        }`}
                      >
                        {STATUS_LABELS[b.status]}
                      </span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                        onClick={() => setQrBatchId(b.batchId)}
                      >
                        View / Download QR
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sections: Supply Chain Timeline & Temperature History for Selected Batch */}
      {selectedBatchId && selectedBatchDetails && (
        <div className="details-grid-2">
          {/* Supply Chain Timeline */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                Supply Chain Timeline — {selectedBatchId}
              </h3>
              <span className="card-badge">On-Chain Custody</span>
            </div>

            <ul className="timeline-list">
              <li className="timeline-item">
                <span className="timeline-dot safe" />
                <div className="timeline-title">
                  Batch Registered by{" "}
                  {formatCompanyLabel(selectedBatchDetails.batch.manufacturer)}
                </div>
                <div className="timeline-meta">
                  {formatTimestamp(selectedBatchDetails.batch.createdAt)}
                  {batchEvents?.registerTx && (
                    <> • Tx: <span className="mono">{shortAddress(batchEvents.registerTx)}</span></>
                  )}
                </div>
              </li>

              {selectedBatchDetails.handovers.map((h, idx) => (
                <li className="timeline-item" key={idx}>
                  <span className="timeline-dot" />
                  <div className="timeline-title">
                    Handover Confirmed: {formatCompanyLabel(h.from)} →{" "}
                    {formatCompanyLabel(h.to)}
                  </div>
                  <div className="timeline-meta">
                    Initiated: {formatTimestamp(h.initiatedAt)} • Confirmed:{" "}
                    {formatTimestamp(h.confirmedAt)}
                    {batchEvents?.handoverTxs?.[idx] && (
                      <>
                        {" "}
                        • Tx:{" "}
                        <span className="mono">
                          {shortAddress(batchEvents.handoverTxs[idx])}
                        </span>
                      </>
                    )}
                  </div>
                </li>
              ))}

              {selectedBatchDetails.pending?.pending && (
                <li className="timeline-item">
                  <span className="timeline-dot" style={{ background: "#f59e0b" }} />
                  <div className="timeline-title">
                    Pending Handover: {formatCompanyLabel(selectedBatchDetails.pending.from)} →{" "}
                    {formatCompanyLabel(selectedBatchDetails.pending.to)}
                  </div>
                  <div className="timeline-meta">
                    Initiated: {formatTimestamp(selectedBatchDetails.pending.initiatedAt)} • Awaiting receiver confirmation
                  </div>
                </li>
              )}
            </ul>
          </div>

          {/* Temperature History */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                Temperature History — {selectedBatchId}
              </h3>
              <span className="card-badge">
                {selectedBatchDetails.readings.length} Readings
              </span>
            </div>

            {selectedBatchDetails.readings.length === 0 ? (
              <p style={{ color: "#64748b", fontSize: "0.88rem" }}>
                No temperature readings recorded for this batch yet.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Temp</th>
                      <th>Sensor</th>
                      <th>Status</th>
                      <th>Recorded At</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedBatchDetails.readings.map((r, idx) => (
                      <tr key={idx}>
                        <td>
                          <strong>{formatTemp(r.tempTenths)}</strong>
                          {r.isSimulated && (
                            <div
                              style={{
                                fontSize: "0.72rem",
                                color: "#64748b",
                              }}
                            >
                              Simulated
                            </div>
                          )}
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
                              r.outOfRange ? "badge-compromised" : "badge-safe"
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
      )}

      <QrModal batchId={qrBatchId} onClose={() => setQrBatchId("")} />
    </div>
  );
}
