// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title InsulinTrack
 * @notice Tamper-proof insulin cold-chain ledger tracking batch registration,
 *         verified supply-chain handovers, and temperature readings (in tenths of °C).
 */
contract InsulinTrack {
    enum Role {
        None,
        Manufacturer,
        Distributor,
        Pharmacy
    }

    enum BatchStatus {
        Safe,
        Compromised
    }

    struct Company {
        address wallet;
        string name;
        Role role;
        bool verified;
    }

    struct Batch {
        string batchId;
        address manufacturer;
        uint256 createdAt;
        int256 minTempTenths;
        int256 maxTempTenths;
        address currentHolder;
        BatchStatus status;
        uint256 handoverCount;
        uint256 tempReadingCount;
        bool exists;
    }

    struct PendingHandover {
        address from;
        address to;
        uint256 initiatedAt;
        bool pending;
    }

    struct HandoverRecord {
        address from;
        address to;
        uint256 initiatedAt;
        uint256 confirmedAt;
    }

    struct TempReading {
        int256 tempTenths;
        uint256 timestamp;
        address recordedBy;
        string sensorId;
        bool isSimulated;
        string note;
        bool outOfRange;
    }

    address public immutable admin;

    mapping(address => Company) private companies;
    address[] private companyAddresses;
    mapping(address => bool) private isKnownCompanyAddress;

    mapping(string => Batch) private batches;
    string[] private batchIds;

    mapping(string => PendingHandover) private pendingHandovers;
    mapping(string => HandoverRecord[]) private handoverHistory;
    mapping(string => TempReading[]) private tempHistory;

    event CompanyUpdated(
        address indexed wallet,
        string name,
        Role role,
        bool verified
    );

    event BatchRegistered(
        string indexed batchIdIndexed,
        string batchId,
        address indexed manufacturer,
        int256 minTempTenths,
        int256 maxTempTenths,
        uint256 timestamp
    );

    event HandoverRecorded(
        string indexed batchIdIndexed,
        string batchId,
        address indexed from,
        address indexed to,
        uint256 timestamp,
        bool confirmed
    );

    event TemperatureRecorded(
        string indexed batchIdIndexed,
        string batchId,
        int256 tempTenths,
        address indexed recordedBy,
        string sensorId,
        uint256 timestamp,
        bool outOfRange,
        bool isSimulated
    );

    event BatchCompromised(
        string indexed batchIdIndexed,
        string batchId,
        int256 tempTenths,
        address indexed recordedBy,
        string sensorId,
        uint256 timestamp
    );

    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin can perform this action");
        _;
    }

    modifier onlyVerifiedCompany() {
        require(companies[msg.sender].verified, "Only verified company allowed");
        _;
    }

    modifier onlyVerifiedManufacturer() {
        Company memory c = companies[msg.sender];
        require(
            c.verified && c.role == Role.Manufacturer,
            "Only verified manufacturer allowed"
        );
        _;
    }

    modifier batchExists(string calldata batchId) {
        require(batches[batchId].exists, "Batch does not exist");
        _;
    }

    constructor() {
        admin = msg.sender;
    }

    /**
     * @notice Register or update a supply-chain company.
     * @param wallet Company wallet address
     * @param name Human-readable company name
     * @param role Company role (Manufacturer, Distributor, Pharmacy)
     * @param verified Whether the company is currently verified
     */
    function setCompany(
        address wallet,
        string calldata name,
        Role role,
        bool verified
    ) external onlyAdmin {
        require(wallet != address(0), "Invalid company address");
        require(bytes(name).length > 0, "Company name required");
        require(role != Role.None, "Invalid company role");

        if (!isKnownCompanyAddress[wallet]) {
            isKnownCompanyAddress[wallet] = true;
            companyAddresses.push(wallet);
        }

        companies[wallet] = Company({
            wallet: wallet,
            name: name,
            role: role,
            verified: verified
        });

        emit CompanyUpdated(wallet, name, role, verified);
    }

    /**
     * @notice Register a new insulin batch (verified manufacturers only).
     * @param batchId Unique batch identifier (e.g., INS-2026-001)
     * @param minTempTenths Minimum permitted temperature in tenths of C (e.g., 20 = 2.0C)
     * @param maxTempTenths Maximum permitted temperature in tenths of C (e.g., 80 = 8.0C)
     */
    function registerBatch(
        string calldata batchId,
        int256 minTempTenths,
        int256 maxTempTenths
    ) external onlyVerifiedManufacturer {
        require(bytes(batchId).length > 0, "Batch ID required");
        require(!batches[batchId].exists, "Batch ID already exists");
        require(minTempTenths < maxTempTenths, "Min temp must be less than max temp");

        batches[batchId] = Batch({
            batchId: batchId,
            manufacturer: msg.sender,
            createdAt: block.timestamp,
            minTempTenths: minTempTenths,
            maxTempTenths: maxTempTenths,
            currentHolder: msg.sender,
            status: BatchStatus.Safe,
            handoverCount: 0,
            tempReadingCount: 0,
            exists: true
        });

        batchIds.push(batchId);

        emit BatchRegistered(
            batchId,
            batchId,
            msg.sender,
            minTempTenths,
            maxTempTenths,
            block.timestamp
        );
    }

    /**
     * @notice Initiate a supply-chain handover from the current holder to a verified company.
     * @param batchId Batch identifier
     * @param to Receiving verified company address
     */
    function recordHandover(
        string calldata batchId,
        address to
    ) external batchExists(batchId) {
        Batch storage b = batches[batchId];
        require(msg.sender == b.currentHolder, "Only current holder can initiate handover");
        require(companies[to].verified, "Receiving company must be verified");
        require(to != msg.sender, "Cannot hand over to self");
        require(!pendingHandovers[batchId].pending, "Handover already pending");

        pendingHandovers[batchId] = PendingHandover({
            from: msg.sender,
            to: to,
            initiatedAt: block.timestamp,
            pending: true
        });

        emit HandoverRecorded(batchId, batchId, msg.sender, to, block.timestamp, false);
    }

    /**
     * @notice Confirm receipt of a pending handover (receiving company only).
     * @param batchId Batch identifier
     */
    function confirmHandover(
        string calldata batchId
    ) external batchExists(batchId) onlyVerifiedCompany {
        PendingHandover memory ph = pendingHandovers[batchId];
        require(ph.pending, "No pending handover for this batch");
        require(msg.sender == ph.to, "Only designated receiver can confirm receipt");

        Batch storage b = batches[batchId];
        b.currentHolder = msg.sender;
        b.handoverCount += 1;

        handoverHistory[batchId].push(
            HandoverRecord({
                from: ph.from,
                to: msg.sender,
                initiatedAt: ph.initiatedAt,
                confirmedAt: block.timestamp
            })
        );

        delete pendingHandovers[batchId];

        emit HandoverRecorded(batchId, batchId, ph.from, msg.sender, block.timestamp, true);
    }

    /**
     * @notice Record a temperature reading for a batch (verified companies only).
     *         Any reading outside [minTempTenths, maxTempTenths] permanently marks
     *         the batch as Compromised.
     */
    function recordTemperature(
        string calldata batchId,
        int256 tempTenths,
        string calldata sensorId,
        bool isSimulated,
        string calldata note
    ) external batchExists(batchId) onlyVerifiedCompany {
        require(bytes(sensorId).length > 0, "Sensor device ID required");

        Batch storage b = batches[batchId];
        bool outOfRange = (tempTenths < b.minTempTenths || tempTenths > b.maxTempTenths);

        tempHistory[batchId].push(
            TempReading({
                tempTenths: tempTenths,
                timestamp: block.timestamp,
                recordedBy: msg.sender,
                sensorId: sensorId,
                isSimulated: isSimulated,
                note: note,
                outOfRange: outOfRange
            })
        );

        b.tempReadingCount += 1;

        emit TemperatureRecorded(
            batchId,
            batchId,
            tempTenths,
            msg.sender,
            sensorId,
            block.timestamp,
            outOfRange,
            isSimulated
        );

        if (outOfRange && b.status != BatchStatus.Compromised) {
            b.status = BatchStatus.Compromised;
            emit BatchCompromised(
                batchId,
                batchId,
                tempTenths,
                msg.sender,
                sensorId,
                block.timestamp
            );
        }
    }

    /**
     * @notice Get full batch details and pending handover state.
     */
    function getBatch(
        string calldata batchId
    )
        external
        view
        batchExists(batchId)
        returns (Batch memory batch, PendingHandover memory pending)
    {
        return (batches[batchId], pendingHandovers[batchId]);
    }

    /**
     * @notice Get complete handover and temperature history for a batch.
     */
    function getHistory(
        string calldata batchId
    )
        external
        view
        batchExists(batchId)
        returns (HandoverRecord[] memory handovers, TempReading[] memory readings)
    {
        return (handoverHistory[batchId], tempHistory[batchId]);
    }

    /**
     * @notice Return all registered batch IDs.
     */
    function getAllBatchIds() external view returns (string[] memory) {
        return batchIds;
    }

    /**
     * @notice Return all registered companies.
     */
    function getAllCompanies() external view returns (Company[] memory) {
        Company[] memory list = new Company[](companyAddresses.length);
        for (uint256 i = 0; i < companyAddresses.length; i++) {
            list[i] = companies[companyAddresses[i]];
        }
        return list;
    }

    /**
     * @notice Return a single company's details.
     */
    function getCompany(address wallet) external view returns (Company memory) {
        return companies[wallet];
    }
}
