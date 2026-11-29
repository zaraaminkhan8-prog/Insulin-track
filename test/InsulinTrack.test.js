const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("InsulinTrack", function () {
  let contract;
  let admin, manufacturer, distributor, pharmacy, unauthorized;

  const Role = {
    None: 0,
    Manufacturer: 1,
    Distributor: 2,
    Pharmacy: 3,
  };

  const BatchStatus = {
    Safe: 0,
    Compromised: 1,
  };

  beforeEach(async function () {
    [admin, manufacturer, distributor, pharmacy, unauthorized] =
      await ethers.getSigners();
    const InsulinTrack = await ethers.getContractFactory("InsulinTrack");
    contract = await InsulinTrack.deploy();
    await contract.waitForDeployment();
  });

  async function registerDefaultCompanies() {
    await contract
      .connect(admin)
      .setCompany(manufacturer.address, "NovoCold Mfg", Role.Manufacturer, true);
    await contract
      .connect(admin)
      .setCompany(distributor.address, "MediFreight", Role.Distributor, true);
    await contract
      .connect(admin)
      .setCompany(pharmacy.address, "CityCare Pharmacy", Role.Pharmacy, true);
  }

  it("allows admin to register companies", async function () {
    await expect(
      contract
        .connect(admin)
        .setCompany(manufacturer.address, "NovoCold Mfg", Role.Manufacturer, true)
    )
      .to.emit(contract, "CompanyUpdated")
      .withArgs(manufacturer.address, "NovoCold Mfg", Role.Manufacturer, true);

    const company = await contract.getCompany(manufacturer.address);
    expect(company.name).to.equal("NovoCold Mfg");
    expect(company.role).to.equal(Role.Manufacturer);
    expect(company.verified).to.equal(true);
  });

  it("rejects company registration from unauthorized accounts", async function () {
    await expect(
      contract
        .connect(unauthorized)
        .setCompany(manufacturer.address, "Fake Mfg", Role.Manufacturer, true)
    ).to.be.revertedWith("Only admin can perform this action");
  });

  it("allows verified manufacturers to register batches", async function () {
    await registerDefaultCompanies();

    await expect(
      contract.connect(manufacturer).registerBatch("INS-2026-001", 20, 80)
    ).to.emit(contract, "BatchRegistered");

    const [batch] = await contract.getBatch("INS-2026-001");
    expect(batch.batchId).to.equal("INS-2026-001");
    expect(batch.manufacturer).to.equal(manufacturer.address);
    expect(batch.currentHolder).to.equal(manufacturer.address);
    expect(batch.minTempTenths).to.equal(20);
    expect(batch.maxTempTenths).to.equal(80);
    expect(batch.status).to.equal(BatchStatus.Safe);
  });

  it("rejects batch registration from unverified companies and non-manufacturers", async function () {
    await registerDefaultCompanies();

    await expect(
      contract.connect(unauthorized).registerBatch("INS-UNAUTH", 20, 80)
    ).to.be.revertedWith("Only verified manufacturer allowed");

    await expect(
      contract.connect(distributor).registerBatch("INS-DIST", 20, 80)
    ).to.be.revertedWith("Only verified manufacturer allowed");
  });

  it("rejects invalid and duplicate batch registrations", async function () {
    await registerDefaultCompanies();

    await expect(
      contract.connect(manufacturer).registerBatch("", 20, 80)
    ).to.be.revertedWith("Batch ID required");

    await expect(
      contract.connect(manufacturer).registerBatch("INS-BAD-TEMP", 80, 20)
    ).to.be.revertedWith("Min temp must be less than max temp");

    await contract.connect(manufacturer).registerBatch("INS-2026-001", 20, 80);

    await expect(
      contract.connect(manufacturer).registerBatch("INS-2026-001", 20, 80)
    ).to.be.revertedWith("Batch ID already exists");
  });

  it("supports valid supply-chain handovers and restricts confirmation to the receiving company", async function () {
    await registerDefaultCompanies();
    await contract.connect(manufacturer).registerBatch("INS-2026-001", 20, 80);

    await expect(
      contract
        .connect(manufacturer)
        .recordHandover("INS-2026-001", distributor.address)
    ).to.emit(contract, "HandoverRecorded");

    // Current holder remains manufacturer until confirmed
    let [batch, pending] = await contract.getBatch("INS-2026-001");
    expect(batch.currentHolder).to.equal(manufacturer.address);
    expect(pending.pending).to.equal(true);
    expect(pending.to).to.equal(distributor.address);

    // Wrong party cannot confirm
    await expect(
      contract.connect(pharmacy).confirmHandover("INS-2026-001")
    ).to.be.revertedWith("Only designated receiver can confirm receipt");

    await expect(
      contract.connect(unauthorized).confirmHandover("INS-2026-001")
    ).to.be.revertedWith("Only verified company allowed");

    // Receiving company confirms
    await expect(
      contract.connect(distributor).confirmHandover("INS-2026-001")
    ).to.emit(contract, "HandoverRecorded");

    [batch, pending] = await contract.getBatch("INS-2026-001");
    expect(batch.currentHolder).to.equal(distributor.address);
    expect(batch.handoverCount).to.equal(1);
    expect(pending.pending).to.equal(false);

    // Handover to pharmacy
    await contract
      .connect(distributor)
      .recordHandover("INS-2026-001", pharmacy.address);
    await contract.connect(pharmacy).confirmHandover("INS-2026-001");

    [batch] = await contract.getBatch("INS-2026-001");
    expect(batch.currentHolder).to.equal(pharmacy.address);
    expect(batch.handoverCount).to.equal(2);
  });

  it("keeps batch safe on normal readings and permanently compromises on out-of-range readings", async function () {
    await registerDefaultCompanies();
    await contract.connect(manufacturer).registerBatch("INS-2026-001", 20, 80);

    // Normal 4.5C (45 tenths)
    await expect(
      contract
        .connect(manufacturer)
        .recordTemperature("INS-2026-001", 45, "SIM-TEMP-01", true, "Normal reading")
    ).to.emit(contract, "TemperatureRecorded");

    let [batch] = await contract.getBatch("INS-2026-001");
    expect(batch.status).to.equal(BatchStatus.Safe);

    // Overheating 15.0C (150 tenths)
    await expect(
      contract
        .connect(manufacturer)
        .recordTemperature(
          "INS-2026-001",
          150,
          "SIM-TEMP-01",
          true,
          "Simulated 3-hour overheating incident"
        )
    )
      .to.emit(contract, "BatchCompromised");

    [batch] = await contract.getBatch("INS-2026-001");
    expect(batch.status).to.equal(BatchStatus.Compromised);

    // Subsequent normal reading cannot make a compromised batch safe again
    await contract
      .connect(manufacturer)
      .recordTemperature("INS-2026-001", 40, "SIM-TEMP-01", true, "Recovery reading");

    [batch] = await contract.getBatch("INS-2026-001");
    expect(batch.status).to.equal(BatchStatus.Compromised);

    const [handovers, readings] = await contract.getHistory("INS-2026-001");
    expect(handovers.length).to.equal(0);
    expect(readings.length).to.equal(3);
    expect(readings[1].outOfRange).to.equal(true);
    expect(readings[1].tempTenths).to.equal(150);
  });

  it("rejects unauthorized temperature submissions", async function () {
    await registerDefaultCompanies();
    await contract.connect(manufacturer).registerBatch("INS-2026-001", 20, 80);

    await expect(
      contract
        .connect(unauthorized)
        .recordTemperature("INS-2026-001", 45, "SIM-TEMP-01", true, "Unauthorized")
    ).to.be.revertedWith("Only verified company allowed");
  });
});
