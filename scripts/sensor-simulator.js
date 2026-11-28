/**
 * InsulinTrack Node.js Sensor Simulator
 *
 * Usage:
 *   node scripts/sensor-simulator.js <BATCH_ID> <normal|hot> [sensorId]
 *
 * Examples:
 *   node scripts/sensor-simulator.js INS-2026-001 normal SIM-NODE-01
 *   node scripts/sensor-simulator.js INS-2026-001 hot SIM-NODE-01
 */
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

async function main() {
  const args = process.argv.slice(2);
  const batchId = args[0] || "INS-2026-001";
  const mode = (args[1] || "normal").toLowerCase();
  const sensorId = args[2] || "SIM-SENSOR-NODE-01";

  const deploymentPath = path.join(__dirname, "..", "deployment.json");
  if (!fs.existsSync(deploymentPath)) {
    console.error(
      "deployment.json not found. Deploy the contract first with: npm run deploy"
    );
    process.exit(1);
  }

  const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
  const provider = new ethers.JsonRpcProvider(deployment.rpcUrl);

  // Use Hardhat Account #1 (Manufacturer) or Account #3 (Pharmacy) as verified company signer
  const signer = await provider.getSigner(1);
  const contract = new ethers.Contract(
    deployment.address,
    deployment.abi,
    signer
  );

  let tempTenths;
  let note;

  if (mode === "hot" || mode === "overheat") {
    tempTenths = 150; // 15.0°C
    note =
      "[SIMULATED DATA] Overheating incident: 15.0°C sustained for 3 hours";
  } else {
    tempTenths = 45; // 4.5°C
    note = "[SIMULATED DATA] Normal cold-chain reading: 4.5°C";
  }

  console.log(`Submitting ${mode.toUpperCase()} simulated reading...`);
  console.log(`  Batch ID:  ${batchId}`);
  console.log(`  Temp:      ${(tempTenths / 10).toFixed(1)}°C`);
  console.log(`  Sensor ID: ${sensorId}`);
  console.log(`  Note:      ${note}`);

  const tx = await contract.recordTemperature(
    batchId,
    tempTenths,
    sensorId,
    true,
    note
  );
  const receipt = await tx.wait();

  console.log(`Transaction confirmed! Hash: ${receipt.hash}`);
  const [batch] = await contract.getBatch(batchId);
  console.log(
    `Updated Batch Status: ${Number(batch.status) === 0 ? "SAFE" : "COMPROMISED"}`
  );
}

main().catch((err) => {
  console.error("Simulator error:", err.reason || err.message || err);
  process.exit(1);
});
