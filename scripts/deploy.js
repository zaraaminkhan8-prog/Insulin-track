const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [admin, manufacturer, distributor, pharmacy] =
    await hre.ethers.getSigners();

  console.log("Deploying InsulinTrack with Admin:", admin.address);

  const InsulinTrack = await hre.ethers.getContractFactory("InsulinTrack");
  const contract = await InsulinTrack.deploy();
  await contract.waitForDeployment();

  const contractAddress = await contract.getAddress();
  console.log("InsulinTrack deployed to:", contractAddress);

  // Seed verified demo supply-chain companies for single-laptop presentation
  console.log("Registering verified demo companies...");
  await (
    await contract
      .connect(admin)
      .setCompany(manufacturer.address, "NovoCold Pharma Mfg", 1, true)
  ).wait();
  await (
    await contract
      .connect(admin)
      .setCompany(distributor.address, "MediFreight Cold Logistics", 2, true)
  ).wait();
  await (
    await contract
      .connect(admin)
      .setCompany(pharmacy.address, "CityCare Pharmacy", 3, true)
  ).wait();

  console.log("Registered Companies:");
  console.log("  Admin:       ", admin.address);
  console.log("  Manufacturer:", manufacturer.address, "(NovoCold Pharma Mfg)");
  console.log("  Distributor: ", distributor.address, "(MediFreight Cold Logistics)");
  console.log("  Pharmacy:    ", pharmacy.address, "(CityCare Pharmacy)");

  const artifact = await hre.artifacts.readArtifact("InsulinTrack");

  const configData = {
    address: contractAddress,
    chainId: 31337,
    rpcUrl: "http://127.0.0.1:8545",
    abi: artifact.abi,
    demoAccounts: {
      admin: admin.address,
      manufacturer: manufacturer.address,
      distributor: distributor.address,
      pharmacy: pharmacy.address,
    },
  };

  // Export config to frontend
  const frontendConfigPath = path.join(
    __dirname,
    "..",
    "frontend",
    "src",
    "contractConfig.json"
  );
  fs.mkdirSync(path.dirname(frontendConfigPath), { recursive: true });
  fs.writeFileSync(frontendConfigPath, JSON.stringify(configData, null, 2));
  console.log("Frontend contract config written to:", frontendConfigPath);

  // Export deployment info for Node.js sensor simulator
  const rootDeployPath = path.join(__dirname, "..", "deployment.json");
  fs.writeFileSync(rootDeployPath, JSON.stringify(configData, null, 2));
  console.log("Deployment config written to:", rootDeployPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
