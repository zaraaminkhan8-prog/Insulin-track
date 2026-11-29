import { ethers } from "ethers";
import contractConfig from "../contractConfig.json";

export const ROLE_LABELS = ["None", "Manufacturer", "Distributor", "Pharmacy"];
export const STATUS_LABELS = ["SAFE", "COMPROMISED"];

export const LOCAL_DEMO_ACCOUNTS = [
  {
    index: 0,
    label: "Admin (Deployer)",
    role: "Admin",
    address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  },
  {
    index: 1,
    label: "NovoCold Pharma Mfg",
    role: "Manufacturer",
    address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  },
  {
    index: 2,
    label: "MediFreight Cold Logistics",
    role: "Distributor",
    address: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
  },
  {
    index: 3,
    label: "CityCare Pharmacy",
    role: "Pharmacy",
    address: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
  },
];

export function isContractConfigured() {
  return Boolean(
    contractConfig &&
      contractConfig.address &&
      Array.isArray(contractConfig.abi) &&
      contractConfig.abi.length > 0
  );
}

export function getContractAddress() {
  return contractConfig?.address || "";
}

export function getRpcUrl() {
  return contractConfig?.rpcUrl || "http://127.0.0.1:8545";
}

export function getReadProvider() {
  return new ethers.JsonRpcProvider(getRpcUrl());
}

export function getReadOnlyContract() {
  if (!isContractConfigured()) {
    throw new Error(
      "Smart contract is not deployed yet. Run `npm run deploy` first."
    );
  }
  const provider = getReadProvider();
  return new ethers.Contract(contractConfig.address, contractConfig.abi, provider);
}

export async function getWriteContract({ useMetaMask, localAccountIndex }) {
  if (!isContractConfigured()) {
    throw new Error(
      "Smart contract is not deployed yet. Run `npm run deploy` first."
    );
  }

  if (useMetaMask) {
    if (!window.ethereum) {
      throw new Error("MetaMask is not installed in this browser.");
    }
    const browserProvider = new ethers.BrowserProvider(window.ethereum);
    const network = await browserProvider.getNetwork();
    if (Number(network.chainId) !== 31337) {
      throw new Error(
        `Wrong network (Chain ID ${network.chainId}). Switch MetaMask to Localhost 8545 (Chain ID 31337).`
      );
    }
    const signer = await browserProvider.getSigner();
    return new ethers.Contract(contractConfig.address, contractConfig.abi, signer);
  }

  const provider = getReadProvider();
  const signer = await provider.getSigner(localAccountIndex);
  return new ethers.Contract(contractConfig.address, contractConfig.abi, signer);
}

export function formatTemp(tenths) {
  return `${(Number(tenths) / 10).toFixed(1)}°C`;
}

export function formatTimestamp(unixSeconds) {
  const num = Number(unixSeconds);
  if (!num) return "—";
  return new Date(num * 1000).toLocaleString();
}

export function shortAddress(addr) {
  if (!addr) return "—";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function parseContractError(err) {
  if (!err) return "Transaction failed.";
  if (err.reason) return err.reason;
  if (err.shortMessage) return err.shortMessage;
  if (err.info?.error?.message) return err.info.error.message;
  return err.message || "Transaction failed.";
}
