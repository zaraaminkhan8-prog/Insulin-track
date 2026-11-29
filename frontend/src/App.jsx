import React, { useState, useEffect, useCallback } from "react";
import {
  LOCAL_DEMO_ACCOUNTS,
  isContractConfigured,
  getReadProvider,
  getReadOnlyContract,
  shortAddress,
  parseContractError,
} from "./utils/blockchain";
import CompanyPortal from "./components/CompanyPortal";
import PatientVerification from "./components/PatientVerification";

export default function App() {
  const urlParams = new URLSearchParams(window.location.search);
  const queryBatch = urlParams.get("batch") || "";

  const [activeTab, setActiveTab] = useState(
    queryBatch ? "patient" : "company"
  );
  const [useMetaMask, setUseMetaMask] = useState(false);
  const [metaMaskAddress, setMetaMaskAddress] = useState("");
  const [localAccountIndex, setLocalAccountIndex] = useState(1); // Default: Manufacturer
  const [networkOnline, setNetworkOnline] = useState(false);
  const [chainId, setChainId] = useState(31337);

  const [adminAddress, setAdminAddress] = useState("");
  const [companies, setCompanies] = useState([]);
  const [batches, setBatches] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [selectedBatchDetails, setSelectedBatchDetails] = useState(null);
  const [batchEvents, setBatchEvents] = useState(null);

  const [banner, setBanner] = useState(null);

  const activeAddress = useMetaMask
    ? metaMaskAddress
    : LOCAL_DEMO_ACCOUNTS[localAccountIndex]?.address || "";

  const notify = (type, message) => {
    setBanner({ type, message });
  };

  const loadBatchDetails = useCallback(async (batchId) => {
    if (!batchId || !isContractConfigured()) {
      setSelectedBatchDetails(null);
      setBatchEvents(null);
      return;
    }
    try {
      const contract = getReadOnlyContract();
      const [, readings] = await contract.getHistory(batchId);
      const [handovers] = await contract.getHistory(batchId);
      const [batch, pending] = await contract.getBatch(batchId);

      // Query events for tx hashes
      const regFilter = contract.filters.BatchRegistered(batchId);
      const regLogs = await contract.queryFilter(regFilter);

      const hoFilter = contract.filters.HandoverRecorded(batchId);
      const hoLogs = await contract.queryFilter(hoFilter);
      const confirmedLogs = hoLogs.filter((l) => l.args.confirmed === true);

      setSelectedBatchDetails({
        batch: {
          batchId: batch.batchId,
          manufacturer: batch.manufacturer,
          createdAt: Number(batch.createdAt),
          minTempTenths: Number(batch.minTempTenths),
          maxTempTenths: Number(batch.maxTempTenths),
          currentHolder: batch.currentHolder,
          status: Number(batch.status),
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
      });

      setBatchEvents({
        registerTx: regLogs[0]?.transactionHash || "",
        handoverTxs: confirmedLogs.map((l) => l.transactionHash),
      });
    } catch {
      setSelectedBatchDetails(null);
    }
  }, []);

  const refreshData = useCallback(
    async (focusBatchId) => {
      try {
        const provider = getReadProvider();
        const net = await provider.getNetwork();
        setNetworkOnline(true);
        setChainId(Number(net.chainId));
      } catch {
        setNetworkOnline(false);
        return;
      }

      if (!isContractConfigured()) return;

      try {
        const contract = getReadOnlyContract();
        const adminAddr = await contract.admin();
        setAdminAddress(adminAddr);

        const rawCompanies = await contract.getAllCompanies();
        setCompanies(
          rawCompanies.map((c) => ({
            wallet: c.wallet,
            name: c.name,
            role: Number(c.role),
            verified: c.verified,
          }))
        );

        const ids = await contract.getAllBatchIds();
        const loadedBatches = await Promise.all(
          ids.map(async (id) => {
            const [b, p] = await contract.getBatch(id);
            return {
              batchId: b.batchId,
              manufacturer: b.manufacturer,
              createdAt: Number(b.createdAt),
              minTempTenths: Number(b.minTempTenths),
              maxTempTenths: Number(b.maxTempTenths),
              currentHolder: b.currentHolder,
              status: Number(b.status),
              handoverCount: Number(b.handoverCount),
              tempReadingCount: Number(b.tempReadingCount),
              pending: {
                from: p.from,
                to: p.to,
                initiatedAt: Number(p.initiatedAt),
                pending: p.pending,
              },
            };
          })
        );

        setBatches(loadedBatches);

        const targetId =
          focusBatchId ||
          selectedBatchId ||
          (loadedBatches.length > 0 ? loadedBatches[0].batchId : "");
        if (targetId) {
          setSelectedBatchId(targetId);
          await loadBatchDetails(targetId);
        }
      } catch (err) {
        notify("error", parseContractError(err));
      }
    },
    [selectedBatchId, loadBatchDetails]
  );

  useEffect(() => {
    refreshData();
  }, []);

  useEffect(() => {
    if (selectedBatchId) {
      loadBatchDetails(selectedBatchId);
    }
  }, [selectedBatchId, loadBatchDetails]);

  const handleConnectMetaMask = async () => {
    if (!window.ethereum) {
      notify(
        "error",
        "MetaMask not detected. You can use the local Hardhat account selector for demoing."
      );
      return;
    }
    try {
      const accounts = await window.ethereum.request({
        method: "eth_requestAccounts",
      });
      if (accounts && accounts.length > 0) {
        setMetaMaskAddress(accounts[0]);
        setUseMetaMask(true);
        notify("success", `Connected MetaMask: ${shortAddress(accounts[0])}`);
      }
    } catch (err) {
      notify("error", parseContractError(err));
    }
  };

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="header-inner">
          <div className="header-top">
            <div className="brand-group">
              <div className="brand-logo" aria-hidden="true">
                <svg
                  width="26"
                  height="26"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#60a5fa"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 2v20M5 9l7-7 7 7M5 15l7 7 7-7" />
                </svg>
              </div>
              <div>
                <h1 className="brand-title">InsulinTrack</h1>
                <p className="brand-subtitle">
                  Tamper-proof insulin cold-chain ledger (EVM)
                </p>
              </div>
            </div>

            <div className="header-controls">
              <div className="network-pill">
                <span
                  className={`status-dot ${networkOnline ? "" : "offline"}`}
                />
                <span>
                  {networkOnline
                    ? `Hardhat Local (${chainId})`
                    : "Node Offline"}
                </span>
              </div>

              <div className="wallet-pill" title={activeAddress}>
                {activeAddress ? shortAddress(activeAddress) : "Not Connected"}
              </div>

              <select
                className="account-select"
                value={useMetaMask ? "metamask" : String(localAccountIndex)}
                onChange={(e) => {
                  if (e.target.value === "metamask") {
                    handleConnectMetaMask();
                  } else {
                    setUseMetaMask(false);
                    setLocalAccountIndex(Number(e.target.value));
                  }
                }}
              >
                {LOCAL_DEMO_ACCOUNTS.map((acc) => (
                  <option key={acc.index} value={acc.index}>
                    {acc.role}: {acc.label}
                  </option>
                ))}
                {metaMaskAddress && (
                  <option value="metamask">
                    MetaMask ({shortAddress(metaMaskAddress)})
                  </option>
                )}
              </select>

              <button
                type="button"
                className="btn-metamask"
                onClick={handleConnectMetaMask}
              >
                {useMetaMask ? "MetaMask Active" : "Connect MetaMask"}
              </button>
            </div>
          </div>

          <nav className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${activeTab === "company" ? "active" : ""}`}
              onClick={() => setActiveTab("company")}
            >
              Company Portal
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === "patient" ? "active" : ""}`}
              onClick={() => setActiveTab("patient")}
            >
              Patient Verification
            </button>
          </nav>
        </div>
      </header>

      <main className="main-content">
        {!isContractConfigured() && (
          <div className="banner banner-error">
            Contract not deployed yet. Start the Hardhat node and run{" "}
            <code>npm run deploy</code> to connect the frontend.
          </div>
        )}

        {banner && (
          <div
            className={`banner ${
              banner.type === "error"
                ? "banner-error"
                : banner.type === "success"
                ? "banner-success"
                : "banner-info"
            }`}
          >
            <span>{banner.message}</span>
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: "3px 8px", fontSize: "0.75rem" }}
              onClick={() => setBanner(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === "company" ? (
          <CompanyPortal
            activeAddress={activeAddress}
            useMetaMask={useMetaMask}
            localAccountIndex={localAccountIndex}
            companies={companies}
            batches={batches}
            selectedBatchId={selectedBatchId}
            setSelectedBatchId={setSelectedBatchId}
            selectedBatchDetails={selectedBatchDetails}
            batchEvents={batchEvents}
            adminAddress={adminAddress}
            onRefresh={refreshData}
            notify={notify}
          />
        ) : (
          <PatientVerification initialBatchId={queryBatch} />
        )}
      </main>
    </div>
  );
}
